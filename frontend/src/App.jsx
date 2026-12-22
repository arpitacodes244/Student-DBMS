
import { useEffect, useMemo, useState } from "react";
import axios from "axios";

const API = "/api";

const modules = {
  students: {
    title: "Students",
    pk: "student_id",
    fields: [
      ["student_name", "Student Name", "text", true],
      ["email", "Email", "email", true],
      ["phone", "Phone (10 digits)", "text", false],
      ["gender", "Gender", "select", true, ["Male", "Female", "Other"]],
      ["dob", "Date of Birth (DD-MM-YYYY)", "dateText", true],
      ["dept_id", "Department", "lookup", true, "departments"],
      ["admission_year", "Admission Year", "number", true]
    ]
  },
  departments: {
    title: "Departments",
    pk: "dept_id",
    fields: [
      ["dept_name", "Department Name", "text", true],
      ["hod_name", "HOD Name", "text", false]
    ]
  },
  faculty: {
    title: "Faculty",
    pk: "faculty_id",
    fields: [
      ["faculty_name", "Faculty Name", "text", true],
      ["email", "Email", "email", true],
      ["phone", "Phone (10 digits)", "text", false],
      ["dept_id", "Department", "lookup", true, "departments"]
    ]
  },
  courses: {
    title: "Courses",
    pk: "course_id",
    fields: [
      ["course_name", "Course Name", "text", true],
      ["credits", "Credits (1–10)", "number", true],
      ["dept_id", "Department", "lookup", true, "departments"],
      ["faculty_id", "Faculty", "lookup", true, "faculty"]
    ]
  },
  enrollments: {
    title: "Enrollments",
    pk: "enrollment_id",
    fields: [
      ["student_id", "Student", "lookup", true, "students"],
      ["course_id", "Course", "lookup", true, "courses"],
      ["enrollment_date", "Enrollment Date", "date", true],
      ["academic_year", "Academic Year (e.g. 2026-27)", "text", true]
    ]
  },
  results: {
    title: "Results",
    pk: "result_id",
    fields: [
      ["enrollment_id", "Enrollment", "lookup", true, "enrollments"],
      ["marks", "Marks (0–100)", "number", true],
      ["grade", "Grade", "text", true],
      ["semester", "Semester (1–8)", "number", true]
    ]
  }
};

const empty = key =>
  Object.fromEntries(modules[key].fields.map(f => [f[0], ""]));

const toISO = value => {
  if (!value) return "";
  const m = String(value).trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : value;
};

const toDMY = value => {
  if (!value) return "";
  const s = String(value).slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
};

const pretty = key =>
  key.replaceAll("_", " ").replace(/\b\w/g, x => x.toUpperCase());

export default function App() {
  const [active, setActive] = useState("students");
  const [rows, setRows] = useState([]);
  const [stats, setStats] = useState({});
  const [lookups, setLookups] = useState({});
  const [form, setForm] = useState({});
  const [editing, setEditing] = useState(null);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = async () => {
    try {
      setLoading(true);

      const [data, dash, refs] = await Promise.all([
        axios.get(`${API}/${active}`),
        axios.get(`${API}/dashboard`),
        axios.get(`${API}/lookups`)
      ]);

      setRows(data.data);
      setStats(dash.data);
      setLookups(refs.data);
    } catch (e) {
      setError(
        e.response?.data?.message ||
        "Cannot connect to backend. Start the backend and check MySQL."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setForm(empty(active));
    setEditing(null);
    setSearch("");
  }, [active]);

  const shown = useMemo(
    () =>
      rows.filter(r =>
        Object.values(r).some(v =>
          String(v ?? "").toLowerCase().includes(search.toLowerCase())
        )
      ),
    [rows, search]
  );

  const change = (name, value) =>
    setForm(old => ({ ...old, [name]: value }));

  const validate = () => {
    const c = modules[active];

    for (const f of c.fields) {
      if (f[3] && !String(form[f[0]] ?? "").trim()) {
        return `${f[1]} is required.`;
      }
    }

    if (["students", "faculty"].includes(active)) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email || "")) {
        return "Enter a valid email address.";
      }

      if (form.phone && !/^\d{10}$/.test(form.phone)) {
        return "Phone number must contain exactly 10 digits.";
      }
    }

    if (active === "students") {
      const dobISO = toISO(form.dob);

      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(dobISO) ||
        Number.isNaN(Date.parse(dobISO))
      ) {
        return "Enter DOB as DD-MM-YYYY.";
      }

      const dob = new Date(`${dobISO}T00:00:00`);
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (dob > today) return "DOB cannot be in the future.";

      const year = Number(form.admission_year);

      if (
        !Number.isInteger(year) ||
        year < 1900 ||
        year > today.getFullYear()
      ) {
        return "Enter a valid admission year.";
      }

      const ageDate = new Date(
        dob.getFullYear() + 17,
        dob.getMonth(),
        dob.getDate()
      );

      if (new Date(year, 0, 1) < ageDate) {
        return "Student must be at least 17 on 1 January of the admission year.";
      }
    }

    if (
      active === "courses" &&
      (
        !Number.isInteger(Number(form.credits)) ||
        Number(form.credits) < 1 ||
        Number(form.credits) > 10
      )
    ) {
      return "Credits must be from 1 to 10.";
    }

    if (
      active === "enrollments" &&
      Date.parse(form.enrollment_date) > Date.now()
    ) {
      return "Enrollment date cannot be in the future.";
    }

    if (
      active === "results" &&
      (
        Number(form.marks) < 0 ||
        Number(form.marks) > 100 ||
        !Number.isFinite(Number(form.marks))
      )
    ) {
      return "Marks must be between 0 and 100.";
    }

    if (
      active === "results" &&
      (
        !Number.isInteger(Number(form.semester)) ||
        Number(form.semester) < 1 ||
        Number(form.semester) > 8
      )
    ) {
      return "Semester must be from 1 to 8.";
    }

    return "";
  };

  const save = async e => {
    e.preventDefault();
    setError("");
    setMessage("");

    const issue = validate();

    if (issue) {
      setError(issue);
      return;
    }

    const payload = { ...form };

    if (active === "students") {
      payload.dob = toISO(form.dob);
    }

    try {
      const url = `${API}/${active}`;

      if (editing) {
        await axios.put(`${url}/${editing}`, payload);
      } else {
        await axios.post(url, payload);
      }

      setMessage(
        editing
          ? "Record updated successfully."
          : "Record added successfully."
      );

      setForm(empty(active));
      setEditing(null);
      await load();
    } catch (e) {
      setError(e.response?.data?.message || "Could not save record.");
    }
  };

  const edit = row => {
    const f = { ...row };

    if (active === "students") {
      f.dob = toDMY(f.dob);
    }

    setForm(
      Object.fromEntries(
        modules[active].fields.map(x => [x[0], f[x[0]] ?? ""])
      )
    );

    setEditing(row[modules[active].pk]);
    setError("");
    setMessage("");

    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const remove = async row => {
    if (!window.confirm("Delete this record? This cannot be undone.")) {
      return;
    }

    try {
      await axios.delete(
        `${API}/${active}/${row[modules[active].pk]}`
      );

      setMessage("Record deleted.");
      setError("");
      await load();
    } catch (e) {
      setError(e.response?.data?.message || "Could not delete record.");
    }
  };

  const optionsFor = key =>
    (lookups[key] || []).map(x => {
      if (key === "departments") return [x.dept_id, x.dept_name];
      if (key === "faculty") return [x.faculty_id, x.faculty_name];
      if (key === "students") return [x.student_id, x.student_name];
      if (key === "courses") return [x.course_id, x.course_name];

      return [x.enrollment_id, x.label];
    });

  const display = (field, value, row) => {
    if (value === null || value === undefined || value === "") {
      return "—";
    }

    if (field === "dob") return toDMY(value);

    const relation = {
      dept_id: "dept_name",
      faculty_id: "faculty_name",
      student_id: "student_name",
      course_id: "course_name"
    };

    if (relation[field] && row[relation[field]]) {
      return row[relation[field]];
    }

    if (field === "enrollment_id" && row.student_name) {
      return `${row.student_name} / ${row.course_name}`;
    }

    return String(value);
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brandIcon">S</div>
          <div>
            <b>Student DBMS</b>
            <small>ADMIN PANEL</small>
          </div>
        </div>

        <p className="navLabel">MAIN MENU</p>

        {Object.entries(modules).map(([key, m]) => (
          <button
            key={key}
            className={`navItem ${active === key ? "active" : ""}`}
            onClick={() => {
              setActive(key);
              setError("");
              setMessage("");
            }}
          >
            <span>
              {({
                students: "♙",
                departments: "▦",
                faculty: "♧",
                courses: "▤",
                enrollments: "☷",
                results: "▥"
              })[key]}
            </span>
            {m.title}
          </button>
        ))}

        <div className="sidebarFoot">
          Student Database<br />
          Management System
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <span className="eyebrow">DATABASE MANAGEMENT</span>
            <h1>Welcome, Administrator</h1>
            <p>Manage student information and academic records.</p>
          </div>

          <div className="adminTag">● Admin</div>
        </header>

        <section className="stats">
          {Object.entries(modules).map(([key, m]) => (
            <div className="statCard" key={key}>
              <span>{m.title}</span>
              <strong>{stats[key] ?? "—"}</strong>
              <small>Total records</small>
            </div>
          ))}
        </section>

        <section className="panel">
          <div className="panelHead">
            <div>
              <span className="eyebrow">RECORD MANAGEMENT</span>
              <h2>{modules[active].title}</h2>
            </div>

            <span className="count">{rows.length} records</span>
          </div>

          {error && <div className="alert error">{error}</div>}
          {message && <div className="alert success">{message}</div>}

          <form className="recordForm" onSubmit={save}>
            <h3>{editing ? "Edit Record" : "Add New Record"}</h3>

            <div className="formGrid">
              {modules[active].fields.map(f => (
                <label key={f[0]}>
                  {f[1]}

                  {f[2] === "lookup" ? (
                    <select
                      required={f[3]}
                      value={form[f[0]] ?? ""}
                      onChange={e => change(f[0], e.target.value)}
                    >
                      <option value="">Select {f[1]}</option>

                      {optionsFor(f[4]).map(([v, l]) => (
                        <option value={v} key={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  ) : f[2] === "select" ? (
                    <select
                      required
                      value={form[f[0]] ?? ""}
                      onChange={e => change(f[0], e.target.value)}
                    >
                      <option value="">Select gender</option>

                      {f[4].map(v => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      required={f[3]}
                      type={f[2] === "dateText" ? "text" : f[2]}
                      placeholder={
                        f[2] === "dateText" ? "DD-MM-YYYY" : f[1]
                      }
                      value={form[f[0]] ?? ""}
                      onChange={e => change(f[0], e.target.value)}
                    />
                  )}
                </label>
              ))}
            </div>

            <div className="formActions">
              <button className="primary" type="submit">
                {editing ? "Update Record" : "Add Record"}
              </button>

              {editing && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setEditing(null);
                    setForm(empty(active));
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="tableHead">
            <h3>All {modules[active].title}</h3>

            <input
              className="search"
              placeholder="Search records..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <div className="tableWrap">
            {loading ? (
              <p className="empty">Loading records...</p>
            ) : shown.length === 0 ? (
              <p className="empty">No records found.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    {modules[active].fields.map(f => (
                      <th key={f[0]}>{pretty(f[0])}</th>
                    ))}
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {shown.map(row => (
                    <tr key={row[modules[active].pk]}>
                      {modules[active].fields.map(f => (
                        <td key={f[0]}>
                          {display(f[0], row[f[0]], row)}
                        </td>
                      ))}

                      <td className="actions">
                        <button
                          onClick={() => edit(row)}
                          className="editBtn"
                        >
                          Edit
                        </button>

                        <button
                          onClick={() => remove(row)}
                          className="deleteBtn"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <footer>
          Student Database Management System · React + Express + MySQL
        </footer>
      </main>
    </div>
  );
}




/*import { useEffect, useMemo, useState } from "react";
import axios from "axios";

const API = "http://localhost:5000/api";
const modules = {
  students: { title:"Students", pk:"student_id", fields:[
    ["student_name","Student Name","text",true],["email","Email","email",true],["phone","Phone (10 digits)","text",false],
    ["gender","Gender","select",true,["Male","Female","Other"]],["dob","Date of Birth (DD-MM-YYYY)","dateText",true],
    ["dept_id","Department","lookup",true,"departments"],["admission_year","Admission Year","number",true]
  ]},
  departments: { title:"Departments", pk:"dept_id", fields:[
    ["dept_name","Department Name","text",true],["hod_name","HOD Name","text",false]
  ]},
  faculty: { title:"Faculty", pk:"faculty_id", fields:[
    ["faculty_name","Faculty Name","text",true],["email","Email","email",true],["phone","Phone (10 digits)","text",false],
    ["dept_id","Department","lookup",true,"departments"]
  ]},
  courses: { title:"Courses", pk:"course_id", fields:[
    ["course_name","Course Name","text",true],["credits","Credits (1–10)","number",true],
    ["dept_id","Department","lookup",true,"departments"],["faculty_id","Faculty","lookup",true,"faculty"]
  ]},
  enrollments: { title:"Enrollments", pk:"enrollment_id", fields:[
    ["student_id","Student","lookup",true,"students"],["course_id","Course","lookup",true,"courses"],
    ["enrollment_date","Enrollment Date","date",true],["academic_year","Academic Year (e.g. 2026-27)","text",true]
  ]},
  results: { title:"Results", pk:"result_id", fields:[
    ["enrollment_id","Enrollment","lookup",true,"enrollments"],["marks","Marks (0–100)","number",true],
    ["grade","Grade","text",true],["semester","Semester (1–8)","number",true]
  ]}
};

const empty = key => Object.fromEntries(modules[key].fields.map(f=>[f[0],""]));
const toISO = value => {
  if (!value) return "";
  const m = String(value).trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : value;
};
const toDMY = value => {
  if (!value) return "";
  const s = String(value).slice(0,10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
};
const pretty = key => key.replaceAll("_"," ").replace(/\b\w/g, x=>x.toUpperCase());

export default function App() {
  const [active,setActive] = useState("students");
  const [rows,setRows] = useState([]);
  const [stats,setStats] = useState({});
  const [lookups,setLookups] = useState({});
  const [form,setForm] = useState({});
  const [editing,setEditing] = useState(null);
  const [search,setSearch] = useState("");
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const [loading,setLoading] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      const [data, dash, refs] = await Promise.all([
        axios.get(`${API}/${active}`), axios.get(`${API}/dashboard`), axios.get(`${API}/lookups`)
      ]);
      setRows(data.data); setStats(dash.data); setLookups(refs.data);
    } catch(e) { setError(e.response?.data?.message || "Cannot connect to backend. Start the backend and check MySQL."); }
    finally { setLoading(false); }
  };
  useEffect(()=>{ load(); setForm(empty(active)); setEditing(null); setSearch(""); },[active]);
  const shown = useMemo(()=>rows.filter(r=>Object.values(r).some(v=>String(v??"").toLowerCase().includes(search.toLowerCase()))),[rows,search]);

  const change = (name,value) => setForm(old=>({...old,[name]:value}));
  const validate = () => {
    const c=modules[active];
    for(const f of c.fields) if(f[3] && !String(form[f[0]]??"").trim()) return `${f[1]} is required.`;
    if(["students","faculty"].includes(active)) {
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email||"")) return "Enter a valid email address.";
      if(form.phone && !/^\d{10}$/.test(form.phone)) return "Phone number must contain exactly 10 digits.";
    }
    if(active==="students") {
      const dobISO=toISO(form.dob);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(dobISO) || Number.isNaN(Date.parse(dobISO))) return "Enter DOB as DD-MM-YYYY.";
      const dob=new Date(`${dobISO}T00:00:00`), today=new Date(); today.setHours(0,0,0,0);
      if(dob>today) return "DOB cannot be in the future.";
      const year=Number(form.admission_year);
      if(!Number.isInteger(year)||year<1900||year>today.getFullYear()) return "Enter a valid admission year.";
      const ageDate=new Date(dob.getFullYear()+17,dob.getMonth(),dob.getDate());
      if(new Date(year,0,1)<ageDate) return "Student must be at least 17 on 1 January of the admission year.";
    }
    if(active==="courses" && (!Number.isInteger(Number(form.credits))||Number(form.credits)<1||Number(form.credits)>10)) return "Credits must be from 1 to 10.";
    if(active==="enrollments" && Date.parse(form.enrollment_date)>Date.now()) return "Enrollment date cannot be in the future.";
    if(active==="results" && (Number(form.marks)<0||Number(form.marks)>100||!Number.isFinite(Number(form.marks)))) return "Marks must be between 0 and 100.";
    if(active==="results" && (!Number.isInteger(Number(form.semester))||Number(form.semester)<1||Number(form.semester)>8)) return "Semester must be from 1 to 8.";
    return "";
  };
  const save = async e => {
    e.preventDefault(); setError(""); setMessage("");
    const issue=validate(); if(issue){setError(issue);return;}
    const payload={...form};
    if(active==="students") payload.dob=toISO(form.dob);
    try {
      const url=`${API}/${active}`;
      if(editing) await axios.put(`${url}/${editing}`,payload); else await axios.post(url,payload);
      setMessage(editing?"Record updated successfully.":"Record added successfully.");
      setForm(empty(active)); setEditing(null); await load();
    } catch(e) { setError(e.response?.data?.message || "Could not save record."); }
  };
  const edit = row => {
    const f={...row};
    if(active==="students") f.dob=toDMY(f.dob);
    setForm(Object.fromEntries(modules[active].fields.map(x=>[x[0],f[x[0]]??""])));
    setEditing(row[modules[active].pk]); setError(""); setMessage("");
    window.scrollTo({top:0,behavior:"smooth"});
  };
  const remove = async row => {
    if(!window.confirm("Delete this record? This cannot be undone.")) return;
    try { await axios.delete(`${API}/${active}/${row[modules[active].pk]}`); setMessage("Record deleted."); setError(""); await load(); }
    catch(e) { setError(e.response?.data?.message || "Could not delete record."); }
  };
  const optionsFor = key => (lookups[key]||[]).map(x=>{
    if(key==="departments") return [x.dept_id,x.dept_name];
    if(key==="faculty") return [x.faculty_id,x.faculty_name];
    if(key==="students") return [x.student_id,x.student_name];
    if(key==="courses") return [x.course_id,x.course_name];
    return [x.enrollment_id,x.label];
  });
  const display = (field,value,row) => {
    if(value===null||value===undefined||value==="") return "—";
    if(field==="dob") return toDMY(value);
    const relation={dept_id:"dept_name",faculty_id:"faculty_name",student_id:"student_name",course_id:"course_name"};
    if(relation[field] && row[relation[field]]) return row[relation[field]];
    if(field==="enrollment_id" && row.student_name) return `${row.student_name} / ${row.course_name}`;
    return String(value);
  };

  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><div className="brandIcon">S</div><div><b>Student DBMS</b><small>ADMIN PANEL</small></div></div>
      <p className="navLabel">MAIN MENU</p>
      {Object.entries(modules).map(([key,m])=><button key={key} className={`navItem ${active===key?"active":""}`} onClick={()=>{setActive(key);setError("");setMessage("");}}>
        <span>{({students:"♙",departments:"▦",faculty:"♧",courses:"▤",enrollments:"☷",results:"▥"})[key]}</span>{m.title}
      </button>)}
      <div className="sidebarFoot">Student Database<br/>Management System</div>
    </aside>
    <main className="main">
      <header className="topbar"><div><span className="eyebrow">DATABASE MANAGEMENT</span><h1>Welcome, Administrator</h1><p>Manage student information and academic records.</p></div><div className="adminTag">● Admin</div></header>
      <section className="stats">
        {Object.entries(modules).map(([key,m])=><div className="statCard" key={key}><span>{m.title}</span><strong>{stats[key]??"—"}</strong><small>Total records</small></div>)}
      </section>
      <section className="panel">
        <div className="panelHead"><div><span className="eyebrow">RECORD MANAGEMENT</span><h2>{modules[active].title}</h2></div><span className="count">{rows.length} records</span></div>
        {error&&<div className="alert error">{error}</div>}{message&&<div className="alert success">{message}</div>}
        <form className="recordForm" onSubmit={save}>
          <h3>{editing?"Edit Record":"Add New Record"}</h3>
          <div className="formGrid">
            {modules[active].fields.map(f=><label key={f[0]}>{f[1]}{f[2]==="lookup"?
              <select required={f[3]} value={form[f[0]]??""} onChange={e=>change(f[0],e.target.value)}><option value="">Select {f[1]}</option>{optionsFor(f[4]).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select>
              :f[2]==="select"?<select required value={form[f[0]]??""} onChange={e=>change(f[0],e.target.value)}><option value="">Select gender</option>{f[4].map(v=><option key={v}>{v}</option>)}</select>
              :<input required={f[3]} type={f[2]==="dateText"?"text":f[2]} placeholder={f[2]==="dateText"?"DD-MM-YYYY":f[1]} value={form[f[0]]??""} onChange={e=>change(f[0],e.target.value)} />}</label>)}
          </div>
          <div className="formActions"><button className="primary" type="submit">{editing?"Update Record":"Add Record"}</button>{editing&&<button type="button" className="secondary" onClick={()=>{setEditing(null);setForm(empty(active));}}>Cancel</button>}</div>
        </form>
        <div className="tableHead"><h3>All {modules[active].title}</h3><input className="search" placeholder="Search records..." value={search} onChange={e=>setSearch(e.target.value)}/></div>
        <div className="tableWrap">{loading?<p className="empty">Loading records...</p>:shown.length===0?<p className="empty">No records found.</p>:
          <table><thead><tr>{modules[active].fields.map(f=><th key={f[0]}>{pretty(f[0])}</th>)}<th>Actions</th></tr></thead>
            <tbody>{shown.map(row=><tr key={row[modules[active].pk]}>{modules[active].fields.map(f=><td key={f[0]}>{display(f[0],row[f[0]],row)}</td>)}<td className="actions"><button onClick={()=>edit(row)} className="editBtn">Edit</button><button onClick={()=>remove(row)} className="deleteBtn">Delete</button></td></tr>)}</tbody>
          </table>}
        </div>
      </section>
      <footer>Student Database Management System · React + Express + MySQL</footer>
    </main>
  </div>;
}
*/
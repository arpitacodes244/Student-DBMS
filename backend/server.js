import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json());

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "student_db",
  port: Number(process.env.DB_PORT || 3306),
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true
});

const configs = {
  departments: {
    table: "Departments", pk: "dept_id",
    fields: ["dept_name", "hod_name"],
    required: ["dept_name"]
  },
  faculty: {
    table: "Faculty", pk: "faculty_id",
    fields: ["faculty_name", "email", "phone", "dept_id"],
    required: ["faculty_name", "email", "dept_id"]
  },
  courses: {
    table: "Courses", pk: "course_id",
    fields: ["course_name", "credits", "dept_id", "faculty_id"],
    required: ["course_name", "credits", "dept_id", "faculty_id"]
  },
  enrollments: {
    table: "Enrollments", pk: "enrollment_id",
    fields: ["student_id", "course_id", "enrollment_date", "academic_year"],
    required: ["student_id", "course_id", "enrollment_date", "academic_year"]
  },
  results: {
    table: "Results", pk: "result_id",
    fields: ["enrollment_id", "marks", "grade", "semester"],
    required: ["enrollment_id", "marks", "grade", "semester"]
  }
};

const emailOK = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ""));
const phoneOK = value => !value || /^\d{10}$/.test(String(value));
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) && !Number.isNaN(Date.parse(value));

function bad(message) { const e = new Error(message); e.status = 400; throw e; }
async function exists(table, column, value) {
  const [rows] = await pool.query(`SELECT 1 FROM ${table} WHERE ${column} = ? LIMIT 1`, [value]);
  return rows.length > 0;
}
async function validateGeneric(module, data) {
  const c = configs[module];
  for (const f of c.required) if (data[f] === undefined || data[f] === null || String(data[f]).trim() === "") bad(`${f.replaceAll("_"," ")} is required.`);
  if (module === "departments") {
    if (String(data.dept_name).trim().length > 100) bad("Department name must be 100 characters or fewer.");
  }
  if (module === "faculty") {
    if (!emailOK(data.email)) bad("Enter a valid faculty email.");
    if (!phoneOK(data.phone)) bad("Phone number must contain exactly 10 digits.");
    if (!(await exists("Departments", "dept_id", data.dept_id))) bad("Select a valid department.");
  }
  if (module === "courses") {
    if (!Number.isInteger(Number(data.credits)) || Number(data.credits) < 1 || Number(data.credits) > 10) bad("Credits must be between 1 and 10.");
    if (!(await exists("Departments", "dept_id", data.dept_id))) bad("Select a valid department.");
    if (!(await exists("Faculty", "faculty_id", data.faculty_id))) bad("Select a valid faculty member.");
  }
  if (module === "enrollments") {
    if (!(await exists("Students", "student_id", data.student_id))) bad("Select a valid student.");
    if (!(await exists("Courses", "course_id", data.course_id))) bad("Select a valid course.");
    if (!isDate(data.enrollment_date)) bad("Enter a valid enrollment date.");
    if (Date.parse(data.enrollment_date) > Date.now()) bad("Enrollment date cannot be in the future.");
    if (String(data.academic_year).trim().length > 20) bad("Academic year must be 20 characters or fewer.");
  }
  if (module === "results") {
    if (!(await exists("Enrollments", "enrollment_id", data.enrollment_id))) bad("Select a valid enrollment.");
    if (!Number.isFinite(Number(data.marks)) || Number(data.marks) < 0 || Number(data.marks) > 100) bad("Marks must be between 0 and 100.");
    if (!Number.isInteger(Number(data.semester)) || Number(data.semester) < 1 || Number(data.semester) > 8) bad("Semester must be between 1 and 8.");
    if (String(data.grade).trim().length > 5) bad("Grade must be 5 characters or fewer.");
  }
}
async function validateStudent(data) {
  for (const f of ["student_name", "email", "dob", "gender", "dept_id", "admission_year"])
    if (data[f] === undefined || data[f] === null || String(data[f]).trim() === "") bad(`${f.replaceAll("_"," ")} is required.`);
  if (!emailOK(data.email)) bad("Enter a valid student email.");
  if (!phoneOK(data.phone)) bad("Phone number must contain exactly 10 digits.");
  if (!isDate(data.dob)) bad("Date of birth must be a valid date in YYYY-MM-DD format.");
  const dob = new Date(`${data.dob}T00:00:00`);
  const today = new Date(); today.setHours(0,0,0,0);
  if (dob > today) bad("Date of birth cannot be in the future.");
  const year = Number(data.admission_year);
  if (!Number.isInteger(year) || year < 1900 || year > today.getFullYear()) bad("Enter a valid admission year.");
  // Age is checked on 1 January of the admission year.
  const cutoff = new Date(year, 0, 1);
  const seventeenth = new Date(dob.getFullYear() + 17, dob.getMonth(), dob.getDate());
  if (cutoff < seventeenth) bad("Student must be at least 17 years old on 1 January of the admission year.");
  if (!(await exists("Departments", "dept_id", data.dept_id))) bad("Select a valid department.");
}

app.get("/api/health", async (_req, res) => {
  try { await pool.query("SELECT 1"); res.json({ message: "Student DBMS API is running and database is connected." }); }
  catch (e) { res.status(500).json({ message: "API is running, but database connection failed.", error: e.message }); }
});

app.get("/api/dashboard", async (_req, res, next) => {
  try {
    const names = ["Departments", "Faculty", "Students", "Courses", "Enrollments", "Results"];
    const counts = {};
    for (const name of names) {
      const [r] = await pool.query(`SELECT COUNT(*) AS total FROM ${name}`);
      counts[name.toLowerCase()] = r[0].total;
    }
    res.json(counts);
  } catch (e) { next(e); }
});

app.get("/api/lookups", async (_req, res, next) => {
  try {
    const [departments] = await pool.query("SELECT dept_id, dept_name FROM Departments ORDER BY dept_name");
    const [faculty] = await pool.query("SELECT faculty_id, faculty_name, dept_id FROM Faculty ORDER BY faculty_name");
    const [students] = await pool.query("SELECT student_id, student_name FROM Students ORDER BY student_name");
    const [courses] = await pool.query("SELECT course_id, course_name FROM Courses ORDER BY course_name");
    const [enrollments] = await pool.query("SELECT e.enrollment_id, CONCAT(s.student_name, ' - ', c.course_name, ' - ', e.academic_year) AS label FROM Enrollments e JOIN Students s ON e.student_id=s.student_id JOIN Courses c ON e.course_id=c.course_id ORDER BY e.enrollment_id DESC");
    res.json({ departments, faculty, students, courses, enrollments });
  } catch (e) { next(e); }
});

app.get("/api/students", async (_req, res, next) => {
  try {
    const [rows] = await pool.query(`SELECT s.*, d.dept_name FROM Students s LEFT JOIN Departments d ON s.dept_id=d.dept_id ORDER BY s.student_id DESC`);
    res.json(rows);
  } catch (e) { next(e); }
});
app.post("/api/students", async (req, res, next) => {
  try {
    const d = req.body; await validateStudent(d);
    const [dup] = await pool.query("SELECT student_id FROM Students WHERE email=?", [d.email]);
    if (dup.length) bad("A student with this email already exists.");
    const [r] = await pool.query("INSERT INTO Students (student_name,email,phone,gender,dob,dept_id,admission_year) VALUES (?,?,?,?,?,?,?)",
      [d.student_name, d.email, d.phone || null, d.gender, d.dob, d.dept_id, d.admission_year]);
    res.status(201).json({ message: "Student added successfully.", id: r.insertId });
  } catch (e) { next(e); }
});
app.put("/api/students/:id", async (req, res, next) => {
  try {
    const d = req.body; await validateStudent(d);
    const [dup] = await pool.query("SELECT student_id FROM Students WHERE email=? AND student_id<>?", [d.email, req.params.id]);
    if (dup.length) bad("Another student already uses this email.");
    await pool.query("UPDATE Students SET student_name=?,email=?,phone=?,gender=?,dob=?,dept_id=?,admission_year=? WHERE student_id=?",
      [d.student_name, d.email, d.phone || null, d.gender, d.dob, d.dept_id, d.admission_year, req.params.id]);
    res.json({ message: "Student updated successfully." });
  } catch (e) { next(e); }
});
app.delete("/api/students/:id", async (req, res, next) => {
  try {
    await pool.query("DELETE FROM Students WHERE student_id=?", [req.params.id]);
    res.json({ message: "Student deleted successfully." });
  } catch (e) { next(e); }
});

for (const [module, c] of Object.entries(configs)) {
  app.get(`/api/${module}`, async (_req, res, next) => {
    try {
      let sql = `SELECT * FROM ${c.table} ORDER BY ${c.pk} DESC`;
      if (module === "faculty") sql = "SELECT f.*, d.dept_name FROM Faculty f LEFT JOIN Departments d ON f.dept_id=d.dept_id ORDER BY f.faculty_id DESC";
      if (module === "courses") sql = "SELECT c.*, d.dept_name, f.faculty_name FROM Courses c LEFT JOIN Departments d ON c.dept_id=d.dept_id LEFT JOIN Faculty f ON c.faculty_id=f.faculty_id ORDER BY c.course_id DESC";
      if (module === "enrollments") sql = "SELECT e.*, s.student_name, c.course_name FROM Enrollments e LEFT JOIN Students s ON e.student_id=s.student_id LEFT JOIN Courses c ON e.course_id=c.course_id ORDER BY e.enrollment_id DESC";
      if (module === "results") sql = "SELECT r.*, e.enrollment_id, s.student_name, c.course_name FROM Results r LEFT JOIN Enrollments e ON r.enrollment_id=e.enrollment_id LEFT JOIN Students s ON e.student_id=s.student_id LEFT JOIN Courses c ON e.course_id=c.course_id ORDER BY r.result_id DESC";
      const [rows] = await pool.query(sql); res.json(rows);
    } catch (e) { next(e); }
  });
  app.post(`/api/${module}`, async (req, res, next) => {
    try {
      const d = req.body; await validateGeneric(module, d);
      if (module === "departments") {
        const [x] = await pool.query("SELECT dept_id FROM Departments WHERE dept_name=?", [d.dept_name]);
        if (x.length) bad("This department name already exists.");
      }
      if (module === "faculty") {
        const [x] = await pool.query("SELECT faculty_id FROM Faculty WHERE email=?", [d.email]);
        if (x.length) bad("This faculty email already exists.");
        if (!emailOK(d.email)) bad("Enter a valid faculty email.");
      }
      if (module === "enrollments") {
        const [x] = await pool.query("SELECT enrollment_id FROM Enrollments WHERE student_id=? AND course_id=? AND academic_year=?", [d.student_id,d.course_id,d.academic_year]);
        if (x.length) bad("This student is already enrolled in this course for that academic year.");
      }
      const values = c.fields.map(f => d[f] === "" ? null : d[f]);
      const [r] = await pool.query(`INSERT INTO ${c.table} (${c.fields.join(",")}) VALUES (${c.fields.map(()=>"?").join(",")})`, values);
      res.status(201).json({ message: "Record added successfully.", id: r.insertId });
    } catch (e) { next(e); }
  });
  app.put(`/api/${module}/:id`, async (req, res, next) => {
    try {
      const d = req.body; await validateGeneric(module, d);
      if (module === "departments") {
        const [x] = await pool.query("SELECT dept_id FROM Departments WHERE dept_name=? AND dept_id<>?", [d.dept_name,req.params.id]);
        if (x.length) bad("This department name already exists.");
      }
      if (module === "faculty") {
        if (!emailOK(d.email)) bad("Enter a valid faculty email.");
        const [x] = await pool.query("SELECT faculty_id FROM Faculty WHERE email=? AND faculty_id<>?", [d.email,req.params.id]);
        if (x.length) bad("This faculty email already exists.");
      }
      if (module === "enrollments") {
        const [x] = await pool.query("SELECT enrollment_id FROM Enrollments WHERE student_id=? AND course_id=? AND academic_year=? AND enrollment_id<>?", [d.student_id,d.course_id,d.academic_year,req.params.id]);
        if (x.length) bad("This student is already enrolled in this course for that academic year.");
      }
      const values = c.fields.map(f => d[f] === "" ? null : d[f]);
      await pool.query(`UPDATE ${c.table} SET ${c.fields.map(f=>`${f}=?`).join(",")} WHERE ${c.pk}=?`, [...values,req.params.id]);
      res.json({ message: "Record updated successfully." });
    } catch (e) { next(e); }
  });
  app.delete(`/api/${module}/:id`, async (req, res, next) => {
    try {
      await pool.query(`DELETE FROM ${c.table} WHERE ${c.pk}=?`, [req.params.id]);
      res.json({ message: "Record deleted successfully." });
    } catch (e) { next(e); }
  });
}

app.use((err, _req, res, _next) => {
  console.error(err);
  if (err.code === "ER_ROW_IS_REFERENCED_2" || err.code === "ER_ROW_IS_REFERENCED") {
    return res.status(409).json({ message: "Cannot delete this record because another table is using it. Delete its dependent records first." });
  }
  if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Duplicate value is not allowed. Check unique fields." });
  res.status(err.status || 500).json({ message: err.message || "Server error." });
});

const port = Number(process.env.PORT || 5000);
app.listen(port, () => console.log(`Backend running at http://localhost:${port}`));

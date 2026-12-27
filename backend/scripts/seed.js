import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

dotenv.config();
const client = new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017');

const seed = async () => {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB_NAME || 'accreditation_evidence_db');
  const departments = [
    { code: 'CSE', name: 'Computer Science & Engineering', hod_name: 'Dr. A. K. Sharma', target_evidence_count: 40 },
    { code: 'ECE', name: 'Electronics & Communication', hod_name: 'Dr. Priya Nair', target_evidence_count: 35 },
    { code: 'ME', name: 'Mechanical Engineering', hod_name: 'Dr. R. Deshmukh', target_evidence_count: 30 },
    { code: 'IT', name: 'Information Technology', hod_name: 'Dr. S. Kulkarni', target_evidence_count: 35 },
  ];
  const departmentIds = {};
  for (const department of departments) {
    await db.collection('departments').updateOne({ code: department.code }, { $setOnInsert: { ...department, created_at: new Date(), updated_at: new Date() } }, { upsert: true });
    const saved = await db.collection('departments').findOne({ code: department.code });
    departmentIds[department.code] = String(saved._id);
  }

  const users = [
    ['admin@college.edu', 'Admin123!', 'System Administrator', 'admin', null],
    ['principal@college.edu', 'Principal123!', 'Dr. M. Venkatesh', 'principal', null],
    ['iqac@college.edu', 'Iqac1234!', 'Dr. Kavita Rao', 'iqac_coordinator', null],
    ['cse.coord@college.edu', 'Coord123!', 'Prof. Rohan Joshi', 'department_coordinator', departmentIds.CSE],
  ];
  for (const [email, password, name, role, department_id] of users) {
    await db.collection('users').updateOne({ email }, { $setOnInsert: {
      name, email, password_hash: await bcrypt.hash(password, 12), role, department_id,
      is_active: true, is_demo: true, created_at: new Date(), updated_at: new Date(),
    } }, { upsert: true });
  }

  const academicYears = [
    { label: '2026-2027', start_date: '2026-07-01', end_date: '2027-06-30', is_active: true },
    { label: '2025-2026', start_date: '2025-07-01', end_date: '2026-06-30', is_active: false },
  ];
  for (const year of academicYears) await db.collection('academic_years').updateOne({ label: year.label }, { $setOnInsert: { ...year, created_at: new Date() } }, { upsert: true });

  const faculty = [
    { name: 'Prof. Neha Gupta', whatsapp_number: '919876543210', department_id: departmentIds.CSE, email: 'neha.gupta@college.edu', designation: 'Assistant Professor', employee_id: 'FAC-CSE-01' },
    { name: 'Dr. Vikram Singh', whatsapp_number: '919876543211', department_id: departmentIds.ECE, email: 'vikram.singh@college.edu', designation: 'Associate Professor', employee_id: 'FAC-ECE-01' },
    { name: 'Prof. Anita Patil', whatsapp_number: '919876543212', department_id: departmentIds.IT, email: 'anita.patil@college.edu', designation: 'Assistant Professor', employee_id: 'FAC-IT-01' },
    { name: 'Dr. Suresh Iyer', whatsapp_number: '919876543213', department_id: departmentIds.ME, email: 'suresh.iyer@college.edu', designation: 'Professor', employee_id: 'FAC-ME-01' },
  ];
  for (const person of faculty) await db.collection('faculty').updateOne({ employee_id: person.employee_id }, { $setOnInsert: { ...person, is_active: true, is_demo: true, created_at: new Date(), updated_at: new Date() } }, { upsert: true });

  const criteria = [
    { framework: 'NAAC', code: '3.2', title: 'Innovation Ecosystem & Research Publications', description: 'Workshops, seminars, MoUs, and research publications supporting innovation.', activity_types: ['Workshop', 'Seminar', 'Research Paper', 'MoU'], required_evidence_types: ['event_circular', 'event_report', 'attendance_sheet', 'research_paper'], keywords: ['research', 'journal', 'publication', 'innovation', 'workshop', 'mou'] },
    { framework: 'NAAC', code: '5.1', title: 'Student Support and Progression', description: 'Capacity building, placement records, skill workshops, and student achievements.', activity_types: ['Workshop', 'Placement', 'Industry Interaction'], required_evidence_types: ['event_circular', 'event_photos', 'placement_record', 'attendance_sheet'], keywords: ['placement', 'skill', 'career', 'student', 'training', 'workshop'] },
    { framework: 'NAAC', code: '6.3', title: 'Faculty Empowerment Strategies', description: 'Faculty development programs and professional certifications.', activity_types: ['FDP'], required_evidence_types: ['fdp_certificate', 'event_circular', 'event_report'], keywords: ['fdp', 'faculty development', 'refresher', 'certification'] },
    { framework: 'NBA', code: '2', title: 'Program Curriculum & Teaching-Learning Processes', description: 'Industry interactions, seminars, and hands-on workshops enhancing curriculum.', activity_types: ['Workshop', 'Seminar', 'Industry Interaction'], required_evidence_types: ['event_circular', 'attendance_sheet', 'event_report', 'industry_interaction'], keywords: ['curriculum', 'workshop', 'seminar', 'industry', 'outcome'] },
    { framework: 'NBA', code: '4', title: "Students' Performance & Placement", description: 'Student achievements, placements, and higher studies records.', activity_types: ['Placement'], required_evidence_types: ['placement_record', 'student_achievement'], keywords: ['placement', 'offer', 'package', 'achievement', 'award'] },
    { framework: 'NIRF', code: 'RP', title: 'Research and Professional Practice', description: 'Publications, patents, and collaborative MoUs.', activity_types: ['Research Paper', 'MoU'], required_evidence_types: ['research_paper', 'mou'], keywords: ['scopus', 'ieee', 'patent', 'mou', 'publication'] },
  ];
  for (const item of criteria) await db.collection('accreditation_criteria').updateOne({ framework: item.framework, code: item.code, academic_year: '2026-2027' }, { $setOnInsert: { ...item, academic_year: '2026-2027', weightage: 30, subcriteria: [], is_active: true, created_at: new Date(), updated_at: new Date() } }, { upsert: true });

  const defaults = {
    key: 'institution_config', institution_name: process.env.DEFAULT_INSTITUTION_NAME || 'Engineering Institute of Technology', institution_code: 'EIT-001',
    default_academic_year: process.env.DEFAULT_ACADEMIC_YEAR || '2026-2027', ai_provider: process.env.AI_PROVIDER || 'disabled', ai_model: process.env.AI_MODEL || 'gpt-4o-mini',
    whatsapp_enabled: false, cloudinary_enabled: false, cloudinary_folder_template: '{institution}/{academic_year}/{department}/{framework}/{criterion}/{event_type}',
    max_file_size_mb: Number(process.env.MAX_FILE_SIZE_MB || 25), activity_requirements: {
      Workshop: ['event_circular', 'attendance_sheet', 'event_photos', 'event_report', 'feedback_report'],
      Seminar: ['event_circular', 'attendance_sheet', 'event_photos', 'event_report'],
      FDP: ['event_circular', 'attendance_sheet', 'fdp_certificate', 'event_report'],
      'Industry Interaction': ['event_circular', 'event_photos', 'industry_interaction', 'event_report'],
      'Research Paper': ['research_paper'], Placement: ['placement_record'], MoU: ['mou'],
    }, updated_at: new Date(),
  };
  await db.collection('integration_settings').updateOne({ key: defaults.key }, { $setOnInsert: defaults }, { upsert: true });
  console.log('Seed data is ready. Demo users: admin@college.edu, principal@college.edu, iqac@college.edu, cse.coord@college.edu');
};

seed().catch((error) => { console.error('Seed failed:', error.message); process.exitCode = 1; }).finally(() => client.close());

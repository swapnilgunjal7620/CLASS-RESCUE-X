export type UserRole =
  | 'SUPER_ADMIN'
  | 'COLLEGE_ADMIN'
  | 'TIMETABLE_COORDINATOR'
  | 'DEPARTMENT_HEAD'
  | 'FACULTY'
  | 'STUDENT';

export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';

export const DAYS_OF_WEEK: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export interface TimeSlot {
  id: string;
  label: string;
  start: string; // HH:mm
  end: string;   // HH:mm
  isBreak?: boolean;
  breakLabel?: string;
}

export const DEFAULT_TIME_SLOTS: TimeSlot[] = [
  { id: 'P1', label: '09:00 – 10:00', start: '09:00', end: '10:00' },
  { id: 'P2', label: '10:00 – 11:00', start: '10:00', end: '11:00' },
  { id: 'B1', label: '11:00 – 11:15', start: '11:00', end: '11:15', isBreak: true, breakLabel: 'Short Break' },
  { id: 'P3', label: '11:15 – 12:15', start: '11:15', end: '12:15' },
  { id: 'P4', label: '12:15 – 13:15', start: '12:15', end: '13:15' },
  { id: 'L1', label: '13:15 – 14:00', start: '13:15', end: '14:00', isBreak: true, breakLabel: 'Lunch Break' },
  { id: 'P5', label: '14:00 – 15:00', start: '14:00', end: '15:00' },
  { id: 'P6', label: '15:00 – 16:00', start: '15:00', end: '16:00' },
  { id: 'P7', label: '16:00 – 17:00', start: '16:00', end: '17:00' },
];

export const TEACHING_SLOTS: TimeSlot[] = DEFAULT_TIME_SLOTS.filter((s) => !s.isBreak);

export interface CollegeSettings {
  collegeName: string;
  collegeCode: string;
  tagline: string;
  city: string;
  academicYear: string;
  semester: string;
  workingDays: DayOfWeek[];
  lectureDurationMins: number;
  lunchBreakSlotId: string;
  shortBreakSlotId: string;
  activeVersionId: string;
  demoMode: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
  pushEnabled: boolean;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  departmentId?: string;
  facultyId?: string;
  studentId?: string;
  classId?: string;
  division?: string;
  avatarUrl?: string;
  designation?: string;
}

export interface UserRecord extends AuthUser {
  passwordHash: string;
  passwordSalt: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  hodName: string;
  hodFacultyId?: string;
  building: string;
  academicYears: string[];
  description: string;
}

export interface AcademicClass {
  id: string;
  departmentId: string;
  name: string; // e.g., SY-A, SY-B, TY-A, BE-A
  academicYear: string; // SY, TY, BE
  semester: string;
  division: string;
  studentCount: number;
  defaultRoomId?: string;
  subjectIds: string[];
  coordinatorFacultyId?: string;
}

export interface Subject {
  id: string;
  name: string;
  shortName: string;
  code: string;
  departmentId: string;
  semester: string;
  type: 'Theory' | 'Practical';
  weeklyLectures: number;
  durationSlots: number; // 1 for theory, 2 for practical
  qualifiedFacultyIds: string[];
  requiredRoomType: 'Classroom' | 'Laboratory';
  minWorkingComputers: number;
  requiredEquipment: string[];
}

export interface FacultyAbsenceRecord {
  id: string;
  date: string;
  reason: string;
  type: 'Full Day' | 'Partial Day';
  fromSlotId?: string;
  status: 'Approved' | 'Pending' | 'Completed';
}

export interface SubstituteHistoryRecord {
  id: string;
  date: string;
  subjectId: string;
  classId: string;
  slotId: string;
  originalFacultyId: string;
}

export interface Faculty {
  id: string;
  employeeCode: string;
  name: string;
  shortName: string;
  departmentId: string;
  designation: string;
  email: string;
  phone: string;
  qualifiedSubjectIds: string[];
  assignedClassIds: string[];
  maxWeeklyHours: number;
  maxDailyHours: number;
  status: 'Available' | 'On Leave' | 'Partial Leave' | 'Busy';
  unavailableDays: DayOfWeek[];
  unavailableSlotIds: { day: DayOfWeek; slotId: string }[];
  preferredSlotIds: string[];
  absenceHistory: FacultyAbsenceRecord[];
  substituteHistory: SubstituteHistoryRecord[];
  avatarUrl?: string;
}

export interface Student {
  id: string;
  studentCode: string;
  name: string;
  departmentId: string;
  academicYear: string;
  classId: string;
  division: string;
  email: string;
  phone: string;
  enrollmentStatus: 'Active' | 'Inactive' | 'Graduated';
}

export type RoomStatus = 'Available' | 'Maintenance' | 'Closed' | 'Reserved';

export interface Room {
  id: string;
  roomNumber: string;
  name: string;
  building: string;
  floor: string;
  type: 'Classroom' | 'Laboratory' | 'Seminar Hall';
  departmentId?: string;
  capacity: number;
  equipment: string[];
  status: RoomStatus;
  maintenanceNote?: string;
  totalComputers: number; // 0 for standard classroom
  practicalSuitability: string[];
  mapX?: number;
  mapY?: number;
}

export type ComputerStatus = 'Working' | 'Faulty' | 'Under Repair' | 'Offline';

export interface MaintenanceHistoryItem {
  id: string;
  date: string;
  issue: string;
  action: string;
  technician: string;
  status: 'Open' | 'In Progress' | 'Resolved';
}

export interface Computer {
  id: string;
  pcNumber: string; // e.g., PC-04
  numericOrder: number;
  labId: string;
  specs: string;
  status: ComputerStatus;
  faultDescription?: string;
  reportedDate?: string;
  repairStatus?: 'None' | 'Pending' | 'In Progress' | 'Resolved';
  assignedTechnician?: string;
  expectedRepairDate?: string;
  maintenanceHistory: MaintenanceHistoryItem[];
}

export interface EquipmentItem {
  id: string;
  assetCode: string;
  name: string;
  category:
    | 'Projector'
    | 'Smartboard'
    | 'Printer'
    | 'Monitor'
    | 'Keyboard'
    | 'Mouse'
    | 'UPS / Power'
    | 'Air Conditioning'
    | 'Network / Wi-Fi'
    | 'Lab Instrument';
  roomId: string;
  status: 'Working' | 'Faulty' | 'Under Repair';
  faultDescription?: string;
  reportedDate?: string;
  assignedTechnician?: string;
  expectedRepairDate?: string;
  maintenanceCount: number;
  lastServicedDate?: string;
}

export interface MaintenanceRequest {
  id: string;
  assetType: 'Computer' | 'Equipment' | 'Room';
  assetId: string;
  assetLabel: string;
  roomId: string;
  issue: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Open' | 'In Progress' | 'Resolved';
  reportedBy: string;
  reportedDate: string;
  assignedTechnician: string;
  expectedRepairDate?: string;
  resolvedDate?: string;
}

export type TimetableEntryStatus = 'Scheduled' | 'Changed' | 'Substituted' | 'Relocated' | 'Cancelled';

export interface TimetableEntry {
  id: string;
  classId: string;
  departmentId: string;
  subjectId: string;
  facultyId: string;
  roomId: string;
  day: DayOfWeek;
  slotId: string; // P1..P7
  durationSlots: number; // 1 or 2
  type: 'Theory' | 'Practical';
  status: TimetableEntryStatus;
  versionId: string;
  originalFacultyId?: string;
  originalRoomId?: string;
  originalDay?: DayOfWeek;
  originalSlotId?: string;
  changeReason?: string;
  updatedAt?: string;
  isSample?: boolean;
}

export interface ValidationIssue {
  id: string;
  code: string;
  severity: 'error' | 'warning';
  category:
    | 'Teacher Clash'
    | 'Class Clash'
    | 'Room Clash'
    | 'Qualification'
    | 'Faculty Availability'
    | 'Room Availability'
    | 'Capacity'
    | 'Room Type'
    | 'Equipment / PCs'
    | 'Weekly Requirement'
    | 'Workload Limit';
  message: string;
  entryIds: string[];
  suggestion?: string;
}

export interface ValidationReport {
  isValid: boolean;
  errorCount: number;
  warningCount: number;
  checkedAt: string;
  issues: ValidationIssue[];
}

export interface RescueProposedAction {
  id: string;
  entryId: string;
  actionType: 'SUBSTITUTE_FACULTY' | 'RELOCATE_ROOM' | 'RESCHEDULE_SLOT' | 'CONTINUE_WITH_REDUCED_CAPACITY' | 'CANCEL_LECTURE';
  title: string;
  description: string;
  before: {
    subjectName: string;
    className: string;
    day: DayOfWeek;
    slotId: string;
    slotLabel: string;
    facultyName: string;
    facultyId: string;
    roomNumber: string;
    roomId: string;
  };
  after: {
    day: DayOfWeek;
    slotId: string;
    slotLabel: string;
    facultyName: string;
    facultyId: string;
    roomNumber: string;
    roomId: string;
  };
  score: number;
  rationale: string;
  validationIssues: ValidationIssue[];
  isValid: boolean;
}

export interface RescueChainNode {
  id: string;
  type: 'disruption' | 'lecture' | 'faculty' | 'room' | 'class' | 'resolution';
  label: string;
  sublabel?: string;
  status: 'alert' | 'affected' | 'resolved' | 'neutral';
}

export interface RescueChainEdge {
  from: string;
  to: string;
  label?: string;
}

export interface Disruption {
  id: string;
  type:
    | 'Faculty Absence'
    | 'Partial Absence'
    | 'Room Closure'
    | 'Lab Closure'
    | 'Computer Failure'
    | 'Equipment Failure'
    | 'Network / Power'
    | 'College Event'
    | 'Lecture Shift';
  title: string;
  description: string;
  reportedBy: string;
  reportedAt: string;
  targetDate?: string;
  targetDay?: DayOfWeek;
  afterSlotId?: string;
  affectedFacultyIds: string[];
  affectedRoomIds: string[];
  affectedComputerIds: string[];
  affectedEntryIds: string[];
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Pending Review' | 'Proposed' | 'Approved' | 'Rejected' | 'Resolved';
  proposedActions: RescueProposedAction[];
  selectedActionIds: string[];
  chain?: { nodes: RescueChainNode[]; edges: RescueChainEdge[] };
  explanation?: string;
  resolvedAt?: string;
  resolutionMinutes?: number;
  language?: string;
  aiSummary?: string;
}

export interface LeaveRequest {
  id: string;
  facultyId: string;
  date: string;
  day: DayOfWeek;
  type: 'Full Day' | 'Partial Day';
  fromSlotId?: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  submittedAt: string;
  reviewedBy?: string;
  disruptionId?: string;
}

export interface NotificationRecord {
  id: string;
  title: string;
  message: string;
  subjectName?: string;
  originalFaculty?: string;
  replacementFaculty?: string;
  originalRoom?: string;
  newRoom?: string;
  originalTime?: string;
  newTime?: string;
  reason?: string;
  implementationDate?: string;
  recipientRoles: UserRole[];
  targetClassIds: string[];
  targetFacultyIds: string[];
  channels: {
    inApp: 'Delivered';
    email: 'Sent' | 'Not Configured';
    sms: 'Sent' | 'Not Configured';
    whatsapp: 'Sent' | 'Not Configured';
    push: 'Sent' | 'Not Configured';
  };
  createdAt: string;
  readByUserIds: string[];
  relatedDisruptionId?: string;
  approvalStatus: 'Approved';
}

export interface AcademicEvent {
  id: string;
  title: string;
  type:
    | 'Semester'
    | 'Holiday'
    | 'Public Holiday'
    | 'Exam'
    | 'Internal Assessment'
    | 'Practical Exam'
    | 'College Event'
    | 'Workshop'
    | 'Seminar'
    | 'Department Event';
  startDate: string;
  endDate: string;
  departmentId?: string;
  description: string;
  isNonWorking: boolean;
}

export interface TimetableVersion {
  id: string;
  label: string;
  createdAt: string;
  createdBy: string;
  reason: string;
  status: 'Draft' | 'Published' | 'Archived';
  entriesCount: number;
  snapshot: TimetableEntry[];
  changesSummary: string[];
  validationReport: ValidationReport;
}

export interface GeneratorCandidate {
  id: string;
  name: string;
  strategy: string;
  scope: 'Full College' | 'Department' | 'Class';
  scopeId?: string;
  metrics: {
    scheduledCount: number;
    requiredCount: number;
    conflictCount: number;
    warningCount: number;
    roomUtilizationPct: number;
    labUtilizationPct: number;
    studentGapCount: number;
    facultyWorkloadStdDev: number;
  };
  validation: ValidationReport;
  entries: TimetableEntry[];
}

export interface DatabaseState {
  settings: CollegeSettings;
  users: UserRecord[];
  departments: Department[];
  classes: AcademicClass[];
  subjects: Subject[];
  faculty: Faculty[];
  students: Student[];
  rooms: Room[];
  computers: Computer[];
  equipment: EquipmentItem[];
  maintenanceRequests: MaintenanceRequest[];
  timetable: TimetableEntry[];
  disruptions: Disruption[];
  leaveRequests: LeaveRequest[];
  notifications: NotificationRecord[];
  academicEvents: AcademicEvent[];
  versions: TimetableVersion[];
  isDemoData: boolean;
}

export interface DashboardSummary {
  totalStudents: number;
  totalFaculty: number;
  totalDepartments: number;
  totalClasses: number;
  totalClassrooms: number;
  totalLabs: number;
  activeTimetableLabel: string;
  todayDay: DayOfWeek;
  todaysLectures: number;
  facultyUnavailable: number;
  activeDisruptions: number;
  pendingApprovals: number;
  availableClassrooms: number;
  workingComputers: number;
  faultyComputers: number;
  pendingMaintenance: number;
  roomUtilizationPct: number;
  labUtilizationPct: number;
}

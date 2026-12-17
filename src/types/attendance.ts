export type AttendanceState = 'not_started' | 'working' | 'on_break' | 'closed';

export type AttendancePunchType =
  | 'clock_in'
  | 'break_start'
  | 'break_end'
  | 'clock_out'
  | 'owner_correction';

export interface AttendanceSchedule {
  id: string;
  ownerId: string;
  sellerAccessId: string;
  employeeName: string;
  timezone: string;
  weeklyMinutesByDay: number[];
  configured: boolean;
}

export interface AttendanceDay {
  id: string;
  ownerId: string;
  sellerAccessId: string;
  employeeUid: string;
  employeeName: string;
  date: string;
  timezone: string;
  state: AttendanceState;
  firstEntryAt: string;
  breakStartedAt: string;
  lastWorkStartedAt: string;
  closedAt: string;
  workedSeconds: number;
  breakSeconds: number;
  scheduledSeconds: number;
  balanceSeconds: number;
  correctionCount: number;
  scheduleConfigured: boolean;
}

export interface AttendanceEvent {
  id: string;
  ownerId: string;
  sellerAccessId: string;
  employeeUid: string;
  employeeName: string;
  dayId: string;
  date: string;
  type: AttendancePunchType;
  occurredAt: string;
  reason?: string;
  beforeWorkedSeconds?: number;
  afterWorkedSeconds?: number;
}

export interface EmployeeClockAccess {
  employeeName: string;
  sellerAccessId: string;
}

export interface EmployeeAttendanceData {
  date: string;
  timezone: string;
  scheduleConfigured: boolean;
  weeklyMinutesByDay: number[];
  today: AttendanceDay | null;
  todayEvents: AttendanceEvent[];
  monthDays: AttendanceDay[];
}

export interface OwnerAttendanceData {
  days: AttendanceDay[];
  events: AttendanceEvent[];
  schedules: AttendanceSchedule[];
}

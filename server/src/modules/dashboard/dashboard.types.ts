import type { TankLocationEnum } from "generated/prisma";

// Counts are always reported for every TankLocationEnum value, including zeros,
// so the dashboard can render a stable set of rows.
export interface TanksByLocation {
  sungaiGerong: number;
  pladju: number;
  /**
   * Tanks under overhaul with no location set. Keeps the breakdown summing to
   * `tanks.underOverhaul` instead of silently losing unsited tanks — Tank.location
   * is optional, so this is reachable.
   */
  unassigned: number;
}

export interface DashboardSummary {
  tanks: {
    total: number;
    /** Tanks with category NON_OVERHAUL. */
    operational: number;
    /** Tanks currently in overhaul (Tank.category = OVERHAUL). */
    underOverhaul: number;
    /**
     * Overhaul tanks whose workflow is finished: at least one process and every process COMPLETED.
     * Tank.category has no COMPLETED member, so process status is the authoritative source for "overhaul done".
     */
    completed: number;
    /**
     * Overhaul tanks with work under way: at least one process started (IN_PROGRESS or
     * COMPLETED) but not every process COMPLETED.
     */
    inProgress: number;
    /** Overhaul tanks with no started process (none at all, or all NOT_STARTED). */
    notStarted: number;
    /** The `underOverhaul` count split per site; its values sum to `underOverhaul`. */
    byLocation: TanksByLocation;
  };
  /**
   * Processes of the tanks under overhaul (non-deleted, category OVERHAUL) — the same set of
   * tanks every other dashboard figure counts. notStarted + inProgress + completed = total.
   */
  processes: ProcessStatusCounts;
  /**
   * Per site: tanks under overhaul and their process completion. Always lists SUNGAI_GERONG
   * and PLADJU; `location: null` (no site set) is listed only when such tanks exist. Tanks
   * and processes sum back to `tanks.underOverhaul` and `processes`.
   */
  locations: LocationProgress[];
  inspectionRequests: { pending: number };
}

export interface ProcessStatusCounts {
  total: number;
  notStarted: number;
  inProgress: number;
  completed: number;
}

export interface LocationProgress {
  location: TankLocationEnum | null;
  tanks: number;
  processes: ProcessStatusCounts;
}

export interface TankProgressProcess {
  id: string;
  name: string;
  type: string;
  sequenceOrder: number;
  status: string;
}

/**
 * The process the dashboard row should name. Resolved on the server so the client renders one
 * unambiguous value instead of re-deriving it: the current in-progress process while work is
 * running, and the highest-sequenceOrder process once every process is completed.
 */
export interface TankProgressDisplayProcess {
  id: string;
  name: string;
  sequenceOrder: number;
  status: string;
}

// One progress row = one overhaul tank.
export interface TankProgressItem {
  id: string;
  tankNo: string;
  location: string | null;
  service: string | null;
  category: string;
  qcInspector: string | null;
  contractorName: string | null;
  createdAt: Date;
  processes: TankProgressProcess[];
  progress: number;
  /** True when the tank has at least one process and every one of them is COMPLETED. */
  allProcessesCompleted: boolean;
  displayProcess: TankProgressDisplayProcess | null;
}

export interface DailyActivityItem {
  id: string;
  description: string;
  reportDate: Date;
  createdAt: Date;
  attachmentCount: number;
  tank: { id: string; tankNo: string } | null;
  tankProcess: { id: string; name: string } | null;
  inspector: { id: string; name: string } | null;
}

export interface DailyActivitySummary {
  date: string;
  total: number;
  items: DailyActivityItem[];
}

export interface DashboardInspectionRequestObject {
  id: string;
  objectType: string;
  objectName: string | null;
  quantity: number;
  unit: string | null;
  locationDetail: string | null;
}

export interface DashboardInspectionRequestItem {
  id: string;
  requestNo: string;
  testType: string;
  status: string;
  requestDate: Date;
  createdAt: Date;
  executionParty: string | null;
  tank: { id: string; tankNo: string } | null;
  tankProcess: { id: string; name: string } | null;
  items: DashboardInspectionRequestObject[];
}

export interface InProcessInspectionRequests {
  total: number;
  items: DashboardInspectionRequestItem[];
}

export interface TestSummary {
  testRecords: {
    passed: number;
    repair: number;
    notStarted: number;
    recent: {
      id: string;
      tankProcessId: string | null;
      testDate: Date | null;
      status: string;
      result: string;
      createdAt: Date;
      inspectionRequest: { id: string; requestNo: string; testType: string } | null;
      tankProcess: { id: string; name: string; tank: { id: string; tankNo: string } } | null;
      createdByUser: { id: string; name: string } | null;
    }[];
  };
  inspectionRequests: {
    notStarted: number;
    inProcess: number;
    repair: number;
    passed: number;
    byType: { testType: string; count: number }[];
    recent: {
      id: string;
      requestNo: string;
      testType: string;
      status: string;
      createdAt: Date;
      tank: { id: string; tankNo: string } | null;
    }[];
  };
}

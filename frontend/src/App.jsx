
import { useState, useEffect, useCallback } from "react";
import {
  LayoutDashboard,
  CheckSquare,
  FolderKanban,
  CalendarDays,
  Users,
  Settings,
  Search,
  Bell,
  Plus,
  Clock,
  CircleCheck,
  ListTodo,
  TrendingUp,
  Trash2,
  ChevronLeft,
  ChevronRight,
  LogOut,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

const API_BASE_URL = (
  import.meta.env.PROD
    ? ""
    : import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/+$/, "");

const teamMemberEmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const safeApiErrorMessages = new Set([
  "Task title is required",
  "Task title must be between 3 and 100 characters",
  "Description must be a string",
  "Description cannot exceed 500 characters",
  "Invalid request body",
  "Invalid task data",
  "Invalid task status",
  "Invalid task ID",
  "Task not found",
  "Request body too large",
  "Internal server error",
  "Failed to fetch tasks",
  "Failed to fetch recent activity",
  "Failed to create task and activity",
  "Failed to update task and activity",
  "Failed to delete task and activity",
  "Name, email, and role are required",
  "Member name is required",
  "Member name cannot exceed 100 characters",
  "Member email is required",
  "Invalid email address",
  "Member role is required",
  "Member role cannot exceed 50 characters",
  "Email already exists",
  "Invalid team member data",
  "Invalid team member ID",
  "Team member not found",
  "Failed to fetch team members",
  "Failed to create team member",
  "Failed to update team member",
  "Failed to delete team member",
  "Failed to validate task assignee",
  "Cannot delete team member while tasks are assigned. Reassign or unassign tasks first.",
  "Name is required",
  "Name cannot exceed 100 characters",
  "Password must be between 12 and 128 characters",
  "Email already registered",
  "Invalid email or password",
  "Too many authentication attempts. Try again later.",
  "Untrusted request origin",
  "Authentication required",
  "Failed to register account",
  "Failed to log in",
  "Failed to log out",
  "Failed to check session",
  "Failed to verify session",
  "Task data is temporarily unavailable until ownership migration is complete",
  "Demo mode is not available",
  "Failed to open demo session",
]);

function fetchWithSession(url, options = {}) {
  return fetch(url, { ...options, credentials: "include" });
}

async function getSafeApiErrorMessage(response, fallback) {
  try {
    const body = await response.json();
    if (
      body &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      typeof body.message === "string" &&
      safeApiErrorMessages.has(body.message)
    ) {
      return body.message;
    }
  } catch {
    return fallback;
  }

  return fallback;
}

async function getCurrentSession() {
  const response = await fetchWithSession(`${API_BASE_URL}/api/auth/session`);
  if (!response.ok) {
    throw new Error(
      await getSafeApiErrorMessage(
        response,
        "Could not verify your session. Please try again."
      )
    );
  }

  const result = await response.json();
  if (
    !result ||
    typeof result !== "object" ||
    Array.isArray(result) ||
    !Object.prototype.hasOwnProperty.call(result, "user") ||
    (result.user !== null &&
      (!result.user ||
        typeof result.user !== "object" ||
        typeof result.user.id !== "string" ||
        typeof result.user.email !== "string" ||
        typeof result.user.name !== "string" ||
        (result.user.isDemo !== undefined &&
          typeof result.user.isDemo !== "boolean")))
  ) {
    throw new Error("Could not verify your session. Please try again.");
  }

  return result.user;
}

async function getRecentActivities(request = fetchWithSession) {
  const response = await request(`${API_BASE_URL}/api/activities`);
  if (!response.ok) {
    const message = await getSafeApiErrorMessage(
      response,
      "Could not load recent activity. Please try again."
    );
    throw new Error(message);
  }

  return response.json();
}

async function getTeamMembersFromApi(request = fetchWithSession) {
  const response = await request(`${API_BASE_URL}/api/team-members`);
  if (!response.ok) {
    throw new Error(
      await getSafeApiErrorMessage(
        response,
        "Could not load team members. Please try again."
      )
    );
  }

  const members = await response.json();
  if (!Array.isArray(members)) {
    throw new Error("Could not load team members. Please try again.");
  }
  return members;
}

function getTaskAssigneeId(task) {
  if (typeof task?.assignee === "string") {
    return task.assignee;
  }
  return typeof task?.assignee?._id === "string" ? task.assignee._id : "";
}

function getTaskAssigneeName(task, members) {
  const assigneeId = getTaskAssigneeId(task);
  if (!assigneeId) {
    return "Unassigned";
  }

  return (
    members.find((member) => member._id === assigneeId)?.name ||
    "Member unavailable"
  );
}

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "My Tasks", icon: CheckSquare },
  { label: "Projects", icon: FolderKanban },
  { label: "Calendar", icon: CalendarDays },
  { label: "Team", icon: Users },
];


const projects = [
  { name: "Website Redesign", category: "Design", color: "bg-purple-500" },
  { name: "TaskFlow App", category: "Development", color: "bg-blue-500" },
  { name: "Backend API", category: "Development", color: "bg-emerald-500" },
];

const activityPresentation = {
  task_created: {
    marker: "NEW",
    message: "Task created",
    color: "bg-purple-100 text-purple-700",
  },
  task_status_changed: {
    marker: "UPD",
    message: "Status changed",
    color: "bg-blue-100 text-blue-700",
  },
  task_deleted: {
    marker: "DEL",
    message: "Task deleted",
    color: "bg-amber-100 text-amber-700",
  },
};

const notificationReadStorageKey = "taskflow.readActivityIds";

function loadReadActivityIds() {
  try {
    const storedIds = window.localStorage.getItem(notificationReadStorageKey);
    if (storedIds === null) {
      return [];
    }

    const parsedIds = JSON.parse(storedIds);
    if (!Array.isArray(parsedIds)) {
      console.warn("Saved notification read state is invalid; ignoring it.");
      return [];
    }

    const validIds = parsedIds.filter(
      (id) => typeof id === "string" && id.length > 0
    );
    if (validIds.length !== parsedIds.length) {
      console.warn("Invalid saved notification IDs were ignored.");
    }

    return [...new Set(validIds)];
  } catch {
    console.warn("Could not read saved notification state; starting unread.");
    return [];
  }
}

function getActivityDisplay(activity) {
  const presentation = activityPresentation[activity.type] || {
    marker: "ACT",
    message: "Task activity",
    color: "bg-slate-100 text-slate-600",
  };
  const message =
    activity.type === "task_status_changed"
      ? `Status changed from ${activity.fromStatus} to ${activity.toStatus}`
      : presentation.message;
  const occurredAt = new Date(activity.createdAt);

  return {
    presentation,
    message,
    timeLabel: Number.isNaN(occurredAt.getTime())
      ? "Unknown time"
      : occurredAt.toLocaleString(),
  };
}

function getCalendarDateKey(value) {
  if (typeof value !== "string") {
    return null;
  }

  const dateMatch = value.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/
  );
  if (!dateMatch) {
    return null;
  }

  const [, yearText, monthText, dayText] = dateMatch;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const calendarDate = new Date(0);
  calendarDate.setUTCHours(0, 0, 0, 0);
  calendarDate.setUTCFullYear(year, month - 1, day);

  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day
  ) {
    return null;
  }

  if (value.length === 10) {
    return value;
  }

  const parsedDate = new Date(value);
  return Number.isNaN(parsedDate.getTime())
    ? null
    : parsedDate.toISOString().slice(0, 10);
}

function isTaskOverdue(task, todayKey) {
  if (!task || task.status === "Completed") {
    return false;
  }

  const dueDateKey = getCalendarDateKey(task.dueDate);
  return dueDateKey !== null && dueDateKey < todayKey;
}

function formatTaskDueDate(value) {
  const dateKey = getCalendarDateKey(value);
  if (!dateKey) {
    return "No due date";
  }

  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function App() {
  const [authStatus, setAuthStatus] = useState("checking");
  const [authMode, setAuthMode] = useState("login");
  const [currentUser, setCurrentUser] = useState(null);
  const [authFormData, setAuthFormData] = useState({
    name: "",
    email: "",
    password: "",
  });
  const [authError, setAuthError] = useState("");
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);
  const [isDemoSubmitting, setIsDemoSubmitting] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [activePage, setActivePage] = useState("Overview");
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const today = new Date();
    return new Date(Date.UTC(today.getFullYear(), today.getMonth(), 1));
  });
  const [tasks, setTasks] = useState([]);
  const [isTasksLoading, setIsTasksLoading] = useState(true);
  const [tasksError, setTasksError] = useState("");
  const [teamMembers, setTeamMembers] = useState([]);
  const [isTeamMembersLoading, setIsTeamMembersLoading] = useState(true);
  const [teamMembersError, setTeamMembersError] = useState("");
  const [teamMembersSuccess, setTeamMembersSuccess] = useState("");
  const [isTeamMemberModalOpen, setIsTeamMemberModalOpen] = useState(false);
  const [editingTeamMemberId, setEditingTeamMemberId] = useState(null);
  const [teamMemberFormData, setTeamMemberFormData] = useState({
    name: "",
    email: "",
    role: "",
  });
  const [teamMemberFormError, setTeamMemberFormError] = useState("");
  const [isTeamMemberSubmitting, setIsTeamMemberSubmitting] = useState(false);
  const [deletingTeamMemberId, setDeletingTeamMemberId] = useState(null);
  const [activities, setActivities] = useState([]);
  const [isActivitiesLoading, setIsActivitiesLoading] = useState(true);
  const [isActivitiesRefreshing, setIsActivitiesRefreshing] = useState(false);
  const [activitiesError, setActivitiesError] = useState("");
  const [isNotificationPanelOpen, setIsNotificationPanelOpen] = useState(false);
  const [readActivityIds, setReadActivityIds] = useState(loadReadActivityIds);
  const [notificationStorageError, setNotificationStorageError] = useState("");
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [isTaskSubmitting, setIsTaskSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All Statuses");
  const [priorityFilter, setPriorityFilter] = useState("All Priorities");
  const [projectFilter, setProjectFilter] = useState("All Projects");

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    project: "TaskFlow App",
    priority: "Medium",
    status: "Pending",
    dueDate: "",
    assignee: "",
  });

  const authenticatedFetch = useCallback(async (url, options) => {
    const response = await fetchWithSession(url, options);
    if (response.status === 401) {
      setCurrentUser(null);
      setAuthStatus("unauthenticated");
      setAuthError("Your session has expired. Please sign in again.");
      setTasks([]);
      setTeamMembers([]);
      setActivities([]);
      setIsNotificationPanelOpen(false);
    }
    return response;
  }, []);

  const projectNames = Array.from(
    new Set([
      ...projects.map((project) => project.name),
      ...tasks
        .map((task) =>
          typeof task.project === "string" ? task.project.trim() : ""
        )
        .filter(Boolean),
      ...(projectFilter === "All Projects" ? [] : [projectFilter]),
    ])
  );
  const projectSummaries = projectNames.map((name) => {
    const project = projects.find((item) => item.name === name);
    const projectTasks = tasks.filter(
      (task) =>
        typeof task.project === "string" && task.project.trim() === name
    );
    const completedTaskCount = projectTasks.filter(
      (task) => task.status === "Completed"
    ).length;

    return {
      name,
      category: project?.category || "Other",
      color: project?.color || "bg-slate-400",
      taskCount: projectTasks.length,
      completedTaskCount,
      completionPercentage:
        projectTasks.length === 0
          ? 0
          : Math.round((completedTaskCount / projectTasks.length) * 100),
    };
  });
  const selectedProjectSummary = projectSummaries.find(
    (project) => project.name === projectFilter
  );
  const unreadActivityCount = activities.filter(
    (activity) =>
      typeof activity._id === "string" && !readActivityIds.includes(activity._id)
  ).length;

  const calendarTasksByDate = new Map();
  tasks.forEach((task) => {
    const dateKey = getCalendarDateKey(task.dueDate);
    if (!dateKey) {
      return;
    }

    const tasksForDate = calendarTasksByDate.get(dateKey) || [];
    tasksForDate.push(task);
    calendarTasksByDate.set(dateKey, tasksForDate);
  });

  const calendarYear = calendarMonth.getUTCFullYear();
  const calendarMonthIndex = calendarMonth.getUTCMonth();
  const daysInCalendarMonth = new Date(
    Date.UTC(calendarYear, calendarMonthIndex + 1, 0)
  ).getUTCDate();
  const firstWeekday = new Date(
    Date.UTC(calendarYear, calendarMonthIndex, 1)
  ).getUTCDay();
  const calendarCells = [
    ...Array.from({ length: firstWeekday }, (_, index) => ({
      key: `leading-${index}`,
      dateKey: null,
      day: null,
      tasks: [],
    })),
    ...Array.from({ length: daysInCalendarMonth }, (_, index) => {
      const day = index + 1;
      const dateKey = `${calendarYear}-${String(calendarMonthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      return {
        key: dateKey,
        dateKey,
        day,
        tasks: calendarTasksByDate.get(dateKey) || [],
      };
    }),
  ];
  const trailingCellCount = (7 - (calendarCells.length % 7)) % 7;
  const paddedCalendarCells = [
    ...calendarCells,
    ...Array.from({ length: trailingCellCount }, (_, index) => ({
      key: `trailing-${index}`,
      dateKey: null,
      day: null,
      tasks: [],
    })),
  ];
  const hasScheduledTasksThisMonth = calendarCells.some(
    (cell) => cell.tasks.length > 0
  );
  const calendarMonthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(calendarMonth);

  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const filteredTasks = tasks.filter((task) => {
    const title = typeof task.title === "string" ? task.title.toLowerCase() : "";
    const description =
      typeof task.description === "string"
        ? task.description.toLowerCase()
        : "";
    const matchesSearch =
      !normalizedSearchQuery ||
      title.includes(normalizedSearchQuery) ||
      description.includes(normalizedSearchQuery);
    const matchesStatus =
      statusFilter === "All Statuses" || task.status === statusFilter;
    const matchesPriority =
      priorityFilter === "All Priorities" ||
      task.priority === priorityFilter;
    const matchesProject =
      activePage !== "My Tasks" ||
      projectFilter === "All Projects" ||
      (typeof task.project === "string" &&
        task.project.trim() === projectFilter);

    return matchesSearch && matchesStatus && matchesPriority && matchesProject;
  });

  const totalTaskCount = tasks.length;
  const inProgressTaskCount = tasks.filter(
    (task) => task.status === "In Progress"
  ).length;
  const completedTaskCount = tasks.filter(
    (task) => task.status === "Completed"
  ).length;
  const unassignedTaskCount = tasks.filter(
    (task) => !getTaskAssigneeId(task)
  ).length;
  const taskCountsByAssignee = new Map();
  tasks.forEach((task) => {
    const assigneeId = getTaskAssigneeId(task);
    if (!assigneeId) {
      return;
    }

    const counts = taskCountsByAssignee.get(assigneeId) || {
      total: 0,
      completed: 0,
      inProgress: 0,
    };
    counts.total += 1;
    if (task.status === "Completed") {
      counts.completed += 1;
    }
    if (task.status === "In Progress") {
      counts.inProgress += 1;
    }
    taskCountsByAssignee.set(assigneeId, counts);
  });
  const pendingTaskCount = tasks.filter(
    (task) => task.status === "Pending"
  ).length;
  const completionRate =
    totalTaskCount === 0
      ? 0
      : Math.round((completedTaskCount / totalTaskCount) * 100);
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const overdueTaskCount = tasks.filter((task) =>
    isTaskOverdue(task, todayKey)
  ).length;

  const stats = [
    {
      title: "Total Tasks",
      value: totalTaskCount.toString(),
      detail: `${pendingTaskCount} pending`,
      icon: ListTodo,
      color: "bg-purple-100 text-purple-600",
    },
    {
      title: "In Progress",
      value: inProgressTaskCount.toString(),
      detail: "Tasks being worked on",
      icon: Clock,
      color: "bg-blue-100 text-blue-600",
    },
    {
      title: "Completed",
      value: completedTaskCount.toString(),
      detail: `${completionRate}% completion rate`,
      icon: CircleCheck,
      color: "bg-green-100 text-green-600",
    },
    {
      title: "Overdue Tasks",
      value: overdueTaskCount.toString(),
      detail: "Need your attention",
      icon: TrendingUp,
      color: "bg-red-100 text-red-600",
    },
  ];

  const weekStart = new Date();
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weeklyActivity = Array.from({ length: 7 }, (_, index) => {
    const dayStart = new Date(weekStart);
    dayStart.setDate(weekStart.getDate() + index);
    const nextDay = new Date(dayStart);
    nextDay.setDate(nextDay.getDate() + 1);
    const created = tasks.filter((task) => {
      if (!task.createdAt) return false;
      const createdAt = new Date(task.createdAt);
      return (
        !Number.isNaN(createdAt.getTime()) &&
        createdAt >= dayStart &&
        createdAt < nextDay
      );
    }).length;

    return {
      day: dayStart.toLocaleDateString("en-US", { weekday: "short" }),
      created,
    };
  });

  const refreshTeamMembers = useCallback(async () => {
    setIsTeamMembersLoading(true);
    setTeamMembersError("");

    try {
      setTeamMembers(await getTeamMembersFromApi(authenticatedFetch));
    } catch (error) {
      console.error(
        "Team member fetch failed:",
        error instanceof Error ? error.name : "UnknownError"
      );
      setTeamMembers([]);
      setTeamMembersError(
        error instanceof Error && safeApiErrorMessages.has(error.message)
          ? error.message
          : "Could not load team members. Please try again."
      );
    } finally {
      setIsTeamMembersLoading(false);
    }
  }, [authenticatedFetch]);

  const refreshActivities = useCallback(async () => {
    setIsActivitiesRefreshing(true);
    try {
      setActivities(await getRecentActivities(authenticatedFetch));
      setActivitiesError("");
    } catch (error) {
      console.error(
        "Recent activity refresh failed:",
        error instanceof Error ? error.name : "UnknownError"
      );
      setActivitiesError(
        error instanceof Error && safeApiErrorMessages.has(error.message)
          ? error.message
          : "Could not load recent activity. Please try again."
      );
      setActivities([]);
    } finally {
      setIsActivitiesRefreshing(false);
    }
  }, [authenticatedFetch]);

  function handleToggleNotificationPanel() {
    const shouldOpen = !isNotificationPanelOpen;
    setIsNotificationPanelOpen(shouldOpen);
    if (shouldOpen) {
      void refreshActivities();
    }
  }

  function handleMarkAllNotificationsRead() {
    const activityIds = activities
      .map((activity) => activity._id)
      .filter((id) => typeof id === "string" && id.length > 0);

    setReadActivityIds(activityIds);
    try {
      window.localStorage.setItem(
        notificationReadStorageKey,
        JSON.stringify(activityIds)
      );
      setNotificationStorageError("");
    } catch {
      console.error("Could not save notification read state.");
      setNotificationStorageError(
        "Read status could not be saved in this browser."
      );
    }
  }

async function checkSession() {
  try {
    const user = await getCurrentSession();
    setCurrentUser(user);
    setAuthStatus(user ? "authenticated" : "unauthenticated");
  } catch (error) {
    console.error(
      "Session check failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    setCurrentUser(null);
    setAuthStatus("error");
    setAuthError(
      error instanceof Error && safeApiErrorMessages.has(error.message)
        ? error.message
        : "Could not verify your session. Please try again."
    );
  }
}

function handleRetrySessionCheck() {
  setAuthStatus("checking");
  setAuthError("");
  void checkSession();
}

useEffect(() => {
  let isActive = true;
  getCurrentSession()
    .then((user) => {
      if (isActive) {
        setCurrentUser(user);
        setAuthStatus(user ? "authenticated" : "unauthenticated");
      }
    })
    .catch((error) => {
      console.error(
        "Session check failed:",
        error instanceof Error ? error.name : "UnknownError"
      );
      if (isActive) {
        setCurrentUser(null);
        setAuthStatus("error");
        setAuthError(
          error instanceof Error && safeApiErrorMessages.has(error.message)
            ? error.message
            : "Could not verify your session. Please try again."
        );
      }
    });

  return () => {
    isActive = false;
  };
}, []);

useEffect(() => {
  if (authStatus !== "authenticated") {
    return undefined;
  }

  let isActive = true;

  async function fetchTasks() {
    try {
      const response = await authenticatedFetch(`${API_BASE_URL}/api/tasks`);

      if (!response.ok) {
        setTasksError(
          await getSafeApiErrorMessage(
            response,
            "Could not load tasks. Please try again."
          )
        );
        return;
      }

      const data = await response.json();
      if (isActive) {
        setTasks(data);
        setTasksError("");
      }
    } catch (error) {
      console.error(
        "Task fetch failed:",
        error instanceof Error ? error.name : "UnknownError"
      );
      if (isActive) {
        setTasksError("Could not load tasks. Please try again.");
      }
    } finally {
      if (isActive) {
        setIsTasksLoading(false);
      }
    }
  }

  async function fetchActivityData() {
    try {
      const activityData = await getRecentActivities(authenticatedFetch);
      if (isActive) {
        setActivities(activityData);
        setActivitiesError("");
      }
    } catch (error) {
      console.error(
        "Recent activity fetch failed:",
        error instanceof Error ? error.name : "UnknownError"
      );
      if (isActive) {
        setActivitiesError(
          error instanceof Error && safeApiErrorMessages.has(error.message)
            ? error.message
            : "Could not load recent activity. Please try again."
        );
      }
    } finally {
      if (isActive) {
        setIsActivitiesLoading(false);
      }
    }
  }

  async function fetchTeamMemberData() {
    try {
      const memberData = await getTeamMembersFromApi(authenticatedFetch);
      if (isActive) {
        setTeamMembers(memberData);
        setTeamMembersError("");
      }
    } catch (error) {
      console.error(
        "Team member fetch failed:",
        error instanceof Error ? error.name : "UnknownError"
      );
      if (isActive) {
        setTeamMembers([]);
        setTeamMembersError(
          error instanceof Error && safeApiErrorMessages.has(error.message)
            ? error.message
            : "Could not load team members. Please try again."
        );
      }
    } finally {
      if (isActive) {
        setIsTeamMembersLoading(false);
      }
    }
  }

  void fetchTasks();
  void fetchActivityData();
  void fetchTeamMemberData();

  return () => {
    isActive = false;
  };
}, [authStatus, authenticatedFetch]);

useEffect(() => {
  if (!isNotificationPanelOpen) {
    return undefined;
  }

  function closePanelOnEscape(event) {
    if (event.key === "Escape") {
      setIsNotificationPanelOpen(false);
    }
  }

  window.addEventListener("keydown", closePanelOnEscape);
  return () => window.removeEventListener("keydown", closePanelOnEscape);
}, [isNotificationPanelOpen]);

function resetAuthenticatedData() {
  setTasks([]);
  setTasksError("");
  setIsTasksLoading(true);
  setTeamMembers([]);
  setTeamMembersError("");
  setTeamMembersSuccess("");
  setIsTeamMembersLoading(true);
  setActivities([]);
  setActivitiesError("");
  setIsActivitiesLoading(true);
  setIsActivitiesRefreshing(false);
  setIsNotificationPanelOpen(false);
  setIsTaskModalOpen(false);
  setIsTeamMemberModalOpen(false);
}

async function handleAuthenticationSubmit(event) {
  event.preventDefault();
  if (isAuthSubmitting || isDemoSubmitting) {
    return;
  }

  const isRegistering = authMode === "register";
  const email = authFormData.email.trim().toLowerCase();
  const name = authFormData.name.trim();

  if (isRegistering && (!name || name.length > 100)) {
    setAuthError("Enter a name between 1 and 100 characters.");
    return;
  }
  if (!email || email.length > 254 || !teamMemberEmailPattern.test(email)) {
    setAuthError("Enter a valid email address.");
    return;
  }
  if (
    authFormData.password.length < 12 ||
    authFormData.password.length > 128
  ) {
    setAuthError("Password must be between 12 and 128 characters.");
    return;
  }

  const body = isRegistering
    ? { name, email, password: authFormData.password }
    : { email, password: authFormData.password };

  setAuthError("");
  setIsAuthSubmitting(true);
  try {
    const response = await fetchWithSession(
      `${API_BASE_URL}/api/auth/${isRegistering ? "register" : "login"}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    );
    if (!response.ok) {
      setAuthError(
        await getSafeApiErrorMessage(
          response,
          isRegistering
            ? "Could not create your account. Please try again."
            : "Could not sign in. Please check your details and try again."
        )
      );
      return;
    }

    const result = await response.json();
    if (
      !result?.user ||
      typeof result.user.id !== "string" ||
      typeof result.user.name !== "string" ||
      typeof result.user.email !== "string"
    ) {
      throw new Error("Invalid authentication response");
    }

    resetAuthenticatedData();
    setAuthFormData({ name: "", email: result.user.email, password: "" });
    setCurrentUser(result.user);
    setAuthStatus("authenticated");
    setActivePage("Overview");
  } catch (error) {
    console.error(
      isRegistering ? "Registration failed:" : "Login failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    setAuthError(
      isRegistering
        ? "Could not create your account. Please try again."
        : "Could not sign in. Please try again."
    );
  } finally {
    setIsAuthSubmitting(false);
  }
}

async function handleExploreDemo() {
  if (isAuthSubmitting || isDemoSubmitting) {
    return;
  }

  setAuthError("");
  setIsDemoSubmitting(true);
  try {
    const response = await fetchWithSession(`${API_BASE_URL}/api/auth/demo`, {
      method: "POST",
    });
    if (!response.ok) {
      setAuthError(
        await getSafeApiErrorMessage(
          response,
          "Could not open the demo workspace. Please try again."
        )
      );
      return;
    }

    const result = await response.json();
    if (
      !result?.user ||
      typeof result.user.id !== "string" ||
      typeof result.user.name !== "string" ||
      typeof result.user.email !== "string" ||
      result.user.isDemo !== true
    ) {
      throw new Error("Invalid demo authentication response");
    }

    resetAuthenticatedData();
    setAuthFormData({ name: "", email: "", password: "" });
    setCurrentUser(result.user);
    setAuthStatus("authenticated");
    setActivePage("Overview");
  } catch (error) {
    console.error(
      "Demo login failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    setAuthError("Could not open the demo workspace. Please try again.");
  } finally {
    setIsDemoSubmitting(false);
  }
}

async function handleLogout() {
  if (isLoggingOut) {
    return;
  }

  setIsLoggingOut(true);
  setLogoutError("");
  try {
    const response = await fetchWithSession(`${API_BASE_URL}/api/auth/logout`, {
      method: "POST",
    });
    if (!response.ok) {
      setLogoutError(
        await getSafeApiErrorMessage(
          response,
          "Could not sign out. Please try again."
        )
      );
      return;
    }

    resetAuthenticatedData();
    setCurrentUser(null);
    setAuthStatus("unauthenticated");
    setAuthMode("login");
    setAuthFormData({ name: "", email: "", password: "" });
    setLogoutError("");
  } catch (error) {
    console.error(
      "Logout failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    setLogoutError("Could not sign out. Please try again.");
  } finally {
    setIsLoggingOut(false);
  }
}

function handleOpenCreateTask() {
  setEditingTaskId(null);
  setFormData({
    title: "",
    description: "",
    project: "TaskFlow App",
    priority: "Medium",
    status: "Pending",
    dueDate: "",
    assignee: "",
  });
  setIsTaskModalOpen(true);
}

function handleEditTask(task) {
  const taskId = task._id || task.id;
  if (!taskId) {
    return;
  }

  const dueDate = task.dueDate ? new Date(task.dueDate) : null;
  setEditingTaskId(taskId);
  setFormData({
    title: task.title || "",
    description: task.description || "",
    project: task.project || "TaskFlow App",
    priority: task.priority || "Medium",
    status: task.status || "Pending",
    dueDate:
      dueDate && !Number.isNaN(dueDate.getTime())
        ? dueDate.toISOString().slice(0, 10)
        : "",
    assignee: getTaskAssigneeId(task),
  });
  setIsTaskModalOpen(true);
}

function handleCloseTaskModal() {
  setIsTaskModalOpen(false);
  setEditingTaskId(null);
}

async function handleTaskSubmit(event) {
  event.preventDefault();

  if (isTaskSubmitting) {
    return;
  }

  const trimmedTitle = formData.title.trim();
  if (trimmedTitle.length < 3 || trimmedTitle.length > 100) {
    alert("Task title must be between 3 and 100 characters.");
    return;
  }

  if (formData.description.length > 500) {
    alert("Description cannot exceed 500 characters.");
    return;
  }

  const taskData = {
    ...formData,
    title: trimmedTitle,
    assignee: formData.assignee || null,
  };
  const isEditing = editingTaskId !== null;
  const taskBeingEdited = isEditing
    ? tasks.find((task) => (task._id || task.id) === editingTaskId)
    : null;

  setIsTaskSubmitting(true);
  try {
    const response = await authenticatedFetch(
      isEditing
        ? `${API_BASE_URL}/api/tasks/${editingTaskId}`
        : `${API_BASE_URL}/api/tasks`,
      {
        method: isEditing ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(taskData),
      },
    );

    if (!response.ok) {
      alert(
        await getSafeApiErrorMessage(
          response,
          isEditing
            ? "Could not update the task. Please try again."
            : "Could not save the task. Please try again."
        )
      );
      return;
    }

    const savedTask = await response.json();

    setTasksError("");
    setTasks((currentTasks) =>
      isEditing
        ? currentTasks.map((task) =>
            (task._id || task.id) === editingTaskId ? savedTask : task
          )
        : [savedTask, ...currentTasks]
    );
    if (
      !isEditing ||
      (taskBeingEdited && taskBeingEdited.status !== taskData.status)
    ) {
      refreshActivities();
    }

    setFormData({
      title: "",
      description: "",
      project: "TaskFlow App",
      priority: "Medium",
      status: "Pending",
      dueDate: "",
      assignee: "",
    });

    setEditingTaskId(null);
    setIsTaskModalOpen(false);
  } catch (error) {
    console.error(
      isEditing ? "Task update failed:" : "Task creation failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    alert(
      isEditing
        ? "Could not update the task. Please try again."
        : "Could not save the task. Please try again."
    );
  } finally {
    setIsTaskSubmitting(false);
  }
}

async function handleStatusChange(taskId, newStatus) {
  try {
    const response = await authenticatedFetch(
      `${API_BASE_URL}/api/tasks/${taskId}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: newStatus }),
      }
    );

    if (!response.ok) {
      alert(
        await getSafeApiErrorMessage(
          response,
          "Could not update task status. Please try again."
        )
      );
      return;
    }

    const updatedTask = await response.json();

    setTasks((currentTasks) =>
      currentTasks.map((task) =>
        (task._id || task.id) === taskId
          ? updatedTask
          : task
      )
    );
    refreshActivities();
  } catch (error) {
    console.error(
      "Task status update failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    alert("Could not update task status. Please try again.");
  }
}

async function handleDeleteTask(taskId) {
  if (!taskId || !window.confirm("Are you sure you want to delete this task?")) {
    return;
  }

  try {
    const response = await authenticatedFetch(
      `${API_BASE_URL}/api/tasks/${taskId}`,
      { method: "DELETE" }
    );

    if (!response.ok) {
      alert(
        await getSafeApiErrorMessage(
          response,
          "Could not delete the task. Please try again."
        )
      );
      return;
    }

    setTasks((currentTasks) =>
      currentTasks.filter((task) => (task._id || task.id) !== taskId)
    );
    refreshActivities();
  } catch (error) {
    console.error(
      "Task deletion failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    alert("Could not delete the task. Please try again.");
  }
}

function handleOpenTeamMemberForm(member = null) {
  setTeamMembersError("");
  setTeamMembersSuccess("");
  setTeamMemberFormError("");
  setEditingTeamMemberId(member?._id || null);
  setTeamMemberFormData({
    name: member?.name || "",
    email: member?.email || "",
    role: member?.role || "",
  });
  setIsTeamMemberModalOpen(true);
}

function handleCloseTeamMemberForm() {
  if (isTeamMemberSubmitting) {
    return;
  }

  setIsTeamMemberModalOpen(false);
  setEditingTeamMemberId(null);
  setTeamMemberFormError("");
}

async function handleTeamMemberSubmit(event) {
  event.preventDefault();
  if (isTeamMemberSubmitting) {
    return;
  }

  const memberData = {
    name: teamMemberFormData.name.trim(),
    email: teamMemberFormData.email.trim(),
    role: teamMemberFormData.role.trim(),
  };
  if (!memberData.name || memberData.name.length > 100) {
    setTeamMemberFormError(
      "Enter a name between 1 and 100 characters."
    );
    return;
  }
  if (
    !memberData.email ||
    memberData.email.length > 254 ||
    !teamMemberEmailPattern.test(memberData.email)
  ) {
    setTeamMemberFormError("Enter a valid email address.");
    return;
  }
  if (!memberData.role || memberData.role.length > 50) {
    setTeamMemberFormError(
      "Enter a role between 1 and 50 characters."
    );
    return;
  }

  const isEditing = editingTeamMemberId !== null;
  setTeamMemberFormError("");
  setTeamMembersSuccess("");
  setIsTeamMemberSubmitting(true);

  try {
    const response = await authenticatedFetch(
      isEditing
        ? `${API_BASE_URL}/api/team-members/${editingTeamMemberId}`
        : `${API_BASE_URL}/api/team-members`,
      {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(memberData),
      }
    );

    if (!response.ok) {
      setTeamMemberFormError(
        await getSafeApiErrorMessage(
          response,
          isEditing
            ? "Could not update this team member. Please try again."
            : "Could not add this team member. Please try again."
        )
      );
      return;
    }

    const savedMember = await response.json();
    setTeamMembers((currentMembers) =>
      isEditing
        ? currentMembers.map((member) =>
            member._id === editingTeamMemberId ? savedMember : member
          )
        : [savedMember, ...currentMembers]
    );
    setTeamMembersError("");
    setTeamMembersSuccess(
      isEditing ? "Team member updated." : "Team member added."
    );
    setIsTeamMemberModalOpen(false);
    setEditingTeamMemberId(null);
    setTeamMemberFormData({ name: "", email: "", role: "" });
  } catch (error) {
    console.error(
      isEditing ? "Team member update failed:" : "Team member creation failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    setTeamMemberFormError(
      isEditing
        ? "Could not update this team member. Please try again."
        : "Could not add this team member. Please try again."
    );
  } finally {
    setIsTeamMemberSubmitting(false);
  }
}

async function handleDeleteTeamMember(member) {
  if (
    !member?._id ||
    deletingTeamMemberId !== null ||
    !window.confirm(`Delete ${member.name}? This action cannot be undone.`)
  ) {
    return;
  }

  setDeletingTeamMemberId(member._id);
  setTeamMembersError("");
  setTeamMembersSuccess("");

  try {
    const response = await authenticatedFetch(
      `${API_BASE_URL}/api/team-members/${member._id}`,
      { method: "DELETE" }
    );
    if (!response.ok) {
      setTeamMembersError(
        await getSafeApiErrorMessage(
          response,
          "Could not delete this team member. Please try again."
        )
      );
      return;
    }

    setTeamMembers((currentMembers) =>
      currentMembers.filter((currentMember) => currentMember._id !== member._id)
    );
    setTeamMembersSuccess("Team member deleted.");
  } catch (error) {
    console.error(
      "Team member deletion failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    setTeamMembersError(
      "Could not delete this team member. Please try again."
    );
  } finally {
    setDeletingTeamMemberId(null);
  }
}

if (authStatus === "checking") {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-white">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900 px-6 py-5 shadow-xl">
        <span
          aria-hidden="true"
          className="h-5 w-5 animate-spin rounded-full border-2 border-slate-500 border-t-purple-400"
        />
        <p role="status" className="text-sm font-medium">
          Checking your TaskFlow session...
        </p>
      </div>
    </main>
  );
}

if (authStatus !== "authenticated") {
  const isRegistering = authMode === "register";

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <section className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div className="bg-gradient-to-br from-blue-950 via-slate-900 to-indigo-950 px-8 py-9 text-white">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-600 text-xl font-bold">
              T
            </div>
            <div>
              <h1 className="text-xl font-bold">TaskFlow</h1>
              <p className="text-xs text-blue-200">Your workspace, organized</p>
            </div>
          </div>
          <h2 className="text-2xl font-bold tracking-tight">
            {isRegistering ? "Create your account" : "Welcome back"}
          </h2>
          <p className="mt-2 text-sm text-blue-100">
            {isRegistering
              ? "Create an account to access your TaskFlow workspace."
              : "Sign in to continue to your TaskFlow workspace."}
          </p>
        </div>

        <div className="p-8">
          {authError && (
            <p
              className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              role="alert"
            >
              {authError}
            </p>
          )}

          {authStatus === "error" && (
            <button
              type="button"
              onClick={handleRetrySessionCheck}
              className="mb-5 text-sm font-semibold text-purple-700 hover:text-purple-900"
            >
              Retry session check
            </button>
          )}

          <form onSubmit={handleAuthenticationSubmit} className="space-y-4">
            {isRegistering && (
              <label className="block text-sm font-medium text-slate-700">
                Name
                <input
                  type="text"
                  autoComplete="name"
                  maxLength={100}
                  required
                  value={authFormData.name}
                  onChange={(event) =>
                    setAuthFormData((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
                />
              </label>
            )}

            <label className="block text-sm font-medium text-slate-700">
              Email
              <input
                type="email"
                autoComplete="email"
                maxLength={254}
                required
                value={authFormData.email}
                onChange={(event) =>
                  setAuthFormData((current) => ({
                    ...current,
                    email: event.target.value,
                  }))
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Password
              <input
                type="password"
                autoComplete={isRegistering ? "new-password" : "current-password"}
                minLength={12}
                maxLength={128}
                required
                value={authFormData.password}
                onChange={(event) =>
                  setAuthFormData((current) => ({
                    ...current,
                    password: event.target.value,
                  }))
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
              />
              {isRegistering && (
                <span className="mt-1.5 block text-xs font-normal text-slate-500">
                  Use 12 to 128 characters.
                </span>
              )}
            </label>

            <button
              type="submit"
              disabled={isAuthSubmitting || isDemoSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-purple-700 disabled:cursor-wait disabled:opacity-70"
            >
              {isAuthSubmitting && (
                <span
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin rounded-full border-2 border-purple-200 border-t-white"
                />
              )}
              {isAuthSubmitting
                ? isRegistering
                  ? "Creating account..."
                  : "Signing in..."
                : isRegistering
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>

          {!isRegistering && (
            <button
              type="button"
              onClick={handleExploreDemo}
              disabled={isAuthSubmitting || isDemoSubmitting}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-70"
            >
              {isDemoSubmitting && (
                <span
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-purple-600"
                />
              )}
              {isDemoSubmitting ? "Opening demo..." : "Explore Demo"}
            </button>
          )}

          <p className="mt-6 text-center text-sm text-slate-500">
            {isRegistering ? "Already have an account?" : "New to TaskFlow?"}{" "}
            <button
              type="button"
              disabled={isAuthSubmitting || isDemoSubmitting}
              onClick={() => {
                setAuthMode(isRegistering ? "login" : "register");
                setAuthError("");
                setAuthFormData((current) => ({
                  ...current,
                  name: "",
                  password: "",
                }));
              }}
              className="font-semibold text-purple-700 hover:text-purple-900 disabled:opacity-50"
            >
              {isRegistering ? "Sign in" : "Create an account"}
            </button>
          </p>
        </div>
      </section>
    </main>
  );
}

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <div className="flex min-h-screen">
        {/* Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-5 md:flex md:flex-col">
          <div className="mb-10 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-600 text-xl font-bold text-white">
              T
            </div>
            <div>
              <h1 className="text-lg font-bold">TaskFlow</h1>
              <p className="text-xs text-slate-500">Team Workspace</p>
            </div>
          </div>

          <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Workspace
          </p>

          <nav className="space-y-2">
            {navigation.map((item) => {
              const Icon = item.icon;
              const active = item.label === activePage;
              const canNavigate =
                item.label === "Overview" ||
                item.label === "My Tasks" ||
                item.label === "Projects" ||
                item.label === "Calendar" ||
                item.label === "Team";

              return (
                <button
                  key={item.label}
                  onClick={
                    canNavigate
                      ? () => {
                          setActivePage(item.label);
                          if (
                            item.label === "Team" &&
                            !isTeamMembersLoading
                          ) {
                            void refreshTeamMembers();
                          }
                        }
                      : undefined
                  }
                  aria-current={active ? "page" : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition ${
                    active
                      ? "bg-purple-50 text-purple-700"
                      : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                  }`}
                >
                  <Icon size={19} />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="mt-auto space-y-2 border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={() => setActivePage("Settings")}
              aria-current={activePage === "Settings" ? "page" : undefined}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm transition ${
                activePage === "Settings"
                  ? "bg-purple-50 font-medium text-purple-700"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              }`}
            >
              <Settings size={19} />
              Settings
            </button>
            <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                <Users size={19} />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">My Workspace</p>
              </div>
            </div>
          </div>
        </aside>

        {/* Main content */}
        <main className="min-w-0 flex-1">
          {/* Top bar */}
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 md:px-8">
            <div>
              <p className="text-sm text-slate-500">Workspace / {activePage}</p>
              <h2 className="mt-1 text-xl font-bold">
                {activePage === "Overview"
                  ? "Dashboard"
                  : activePage === "Projects"
                    ? "Projects"
                    : activePage === "Calendar"
                      ? "Calendar"
                      : activePage === "Team"
                        ? "Team"
                        : activePage === "Settings"
                          ? "Settings"
                          : "My Tasks"}
              </h2>
            </div>

            <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto sm:flex-nowrap">
              <div className="flex w-full items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 sm:w-auto">
                <Search size={17} className="text-slate-400" />
                <input
                  type="text"
                  placeholder="Search tasks..."
                  aria-label="Search tasks by title or description"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none sm:w-36 sm:flex-none"
                />
              </div>

              <div className="relative">
                <button
                  type="button"
                  aria-label={
                    unreadActivityCount > 0
                      ? `Notifications, ${unreadActivityCount} unread`
                      : "Notifications"
                  }
                  aria-expanded={isNotificationPanelOpen}
                  aria-controls={
                    isNotificationPanelOpen
                      ? "notification-panel"
                      : undefined
                  }
                  onClick={handleToggleNotificationPanel}
                  className="relative rounded-xl border border-slate-200 p-2.5 hover:bg-slate-50"
                >
                  <Bell size={19} aria-hidden="true" />
                  {unreadActivityCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white"
                    >
                      {unreadActivityCount > 9 ? "9+" : unreadActivityCount}
                    </span>
                  )}
                </button>

                {isNotificationPanelOpen && (
                  <div
                    id="notification-panel"
                    role="region"
                    aria-label="Notifications"
                    className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
                  >
                    <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4">
                      <div>
                        <h2 className="font-bold text-slate-800">
                          Notifications
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                          Recent task activity
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Close notifications"
                        onClick={() => setIsNotificationPanelOpen(false)}
                        className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
                      >
                        Close
                      </button>
                    </div>

                    <div className="max-h-[70vh] overflow-y-auto p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-slate-500">
                          {unreadActivityCount} unread
                        </p>
                        <button
                          type="button"
                          onClick={handleMarkAllNotificationsRead}
                          disabled={
                            unreadActivityCount === 0 ||
                            isActivitiesLoading ||
                            isActivitiesRefreshing ||
                            Boolean(activitiesError)
                          }
                          className="text-xs font-semibold text-purple-600 hover:text-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Mark all as read
                        </button>
                      </div>

                      {notificationStorageError && (
                        <p
                          className="mb-3 text-xs text-amber-700"
                          role="status"
                        >
                          {notificationStorageError}
                        </p>
                      )}

                      {isActivitiesLoading || isActivitiesRefreshing ? (
                        <p className="py-4 text-sm text-slate-500" role="status">
                          Loading notifications...
                        </p>
                      ) : activitiesError ? (
                        <p className="py-4 text-sm text-red-600" role="alert">
                          {activitiesError}
                        </p>
                      ) : activities.length === 0 ? (
                        <p className="py-4 text-sm text-slate-500">
                          No recent notifications.
                        </p>
                      ) : (
                        <ul className="space-y-3">
                          {activities.map((activity) => {
                            const { presentation, message, timeLabel } =
                              getActivityDisplay(activity);
                            const isRead =
                              typeof activity._id === "string" &&
                              readActivityIds.includes(activity._id);

                            return (
                              <li
                                key={activity._id}
                                className={`flex gap-3 rounded-xl p-3 ${
                                  isRead ? "bg-white" : "bg-purple-50"
                                }`}
                              >
                                <span
                                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${presentation.color}`}
                                >
                                  {presentation.marker}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm text-slate-700">
                                    {message}{" "}
                                    <span className="font-semibold text-slate-900">
                                      {activity.taskTitle}
                                    </span>
                                  </p>
                                  <time
                                    className="mt-1 block text-xs text-slate-500"
                                    dateTime={activity.createdAt}
                                  >
                                    {timeLabel}
                                  </time>
                                </div>
                                {!isRead && (
                                  <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-purple-600" />
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {logoutError && (
                <p className="text-xs text-red-600" role="alert">
                  {logoutError}
                </p>
              )}
              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                aria-label={`Sign out ${currentUser?.email || "of TaskFlow"}`}
                className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-wait disabled:opacity-60"
              >
                {isLoggingOut ? (
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-purple-600"
                  />
                ) : (
                  <LogOut size={17} aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {isLoggingOut ? "Signing out..." : "Sign out"}
                </span>
              </button>

<button
  type="button"
  onClick={handleOpenCreateTask}
  className="flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-purple-700"
>
  <Plus size={18} />
  <span className="hidden sm:inline">New Task</span>
</button>

            </div>
          </header>

          <div className="space-y-8 p-5 md:p-8">
            {activePage === "Overview" && (
              <>
            {/* Welcome section */}
            <section className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">
                  Welcome to TaskFlow
                </h2>
                <p className="mt-2 text-sm text-slate-500">
                  Here's what's happening in your workspace today.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <p className="text-xs text-slate-500">This week</p>
                <p className="mt-1 text-sm font-semibold">
                  Your productivity overview
                </p>
              </div>
            </section>

            {/* Analytics cards */}
            <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
              {isTasksLoading ? (
                <p
                  className="col-span-full text-sm text-slate-500"
                  role="status"
                >
                  Loading tasks...
                </p>
              ) : tasksError ? (
                <p
                  className="col-span-full text-sm text-red-600"
                  role="alert"
                >
                  {tasksError}
                </p>
              ) : (
                stats.map((stat) => {
                  const Icon = stat.icon;

                  return (
                    <div
                      key={stat.title}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-slate-500">
                          {stat.title}
                        </p>
                        <div className={`rounded-xl p-3 ${stat.color}`}>
                          <Icon size={21} />
                        </div>
                      </div>

                      <p className="mt-5 text-3xl font-bold">{stat.value}</p>
                      <p className="mt-2 text-xs text-slate-500">
                        {stat.detail}
                      </p>
                    </div>
                  );
                })
              )}
            </section>
              </>
            )}

            {activePage === "Projects" && (
              <section>
                <div className="mb-6">
                  <h2 className="text-2xl font-bold tracking-tight">
                    Projects
                  </h2>
                  <p className="mt-2 text-sm text-slate-500">
                    Track task completion across your projects.
                  </p>
                </div>

                {isTasksLoading ? (
                  <p
                    className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500"
                    role="status"
                  >
                    Loading projects...
                  </p>
                ) : tasksError ? (
                  <p
                    className="rounded-2xl border border-red-200 bg-white p-6 text-sm text-red-600"
                    role="alert"
                  >
                    {tasksError}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                    {projectSummaries.map((project) => (
                      <button
                        key={project.name}
                        type="button"
                        onClick={() => {
                          setProjectFilter(project.name);
                          setActivePage("My Tasks");
                        }}
                        aria-label={`View tasks for ${project.name}`}
                        className="rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-purple-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300"
                      >
                        <div className="mb-5 flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-bold text-slate-800">
                              {project.name}
                            </h3>
                            <p className="mt-1 text-xs text-slate-500">
                              {project.category}
                            </p>
                          </div>
                          <span className="text-lg font-bold text-slate-700">
                            {project.completionPercentage}%
                          </span>
                        </div>

                        <div className="mb-2 flex justify-between text-xs text-slate-500">
                          <span>
                            {project.taskCount}{" "}
                            {project.taskCount === 1 ? "task" : "tasks"}
                          </span>
                          <span>
                            {project.completedTaskCount} completed
                          </span>
                        </div>
                        <div
                          className="h-2 overflow-hidden rounded-full bg-slate-100"
                          role="progressbar"
                          aria-label={`${project.name} completion`}
                          aria-valuenow={project.completionPercentage}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className={`h-full rounded-full ${project.color}`}
                            style={{
                              width: `${project.completionPercentage}%`,
                            }}
                          />
                        </div>

                        {project.taskCount === 0 && (
                          <p className="mt-4 text-sm text-slate-500">
                            No tasks yet. Select this project to view its task
                            list.
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Recent Tasks and Project Progress */}
            {activePage === "Calendar" && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold">Monthly Calendar</h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Tasks are shown on their due dates.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      aria-label="Previous month"
                      onClick={() =>
                        setCalendarMonth(
                          (month) =>
                            new Date(
                              Date.UTC(
                                month.getUTCFullYear(),
                                month.getUTCMonth() - 1,
                                1
                              )
                            )
                        )
                      }
                      className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <p
                      className="min-w-36 text-center font-semibold"
                      aria-live="polite"
                    >
                      {calendarMonthLabel}
                    </p>
                    <button
                      type="button"
                      aria-label="Next month"
                      onClick={() =>
                        setCalendarMonth(
                          (month) =>
                            new Date(
                              Date.UTC(
                                month.getUTCFullYear(),
                                month.getUTCMonth() + 1,
                                1
                              )
                            )
                        )
                      }
                      className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <div className="grid min-w-[700px] grid-cols-7 border-l border-t border-slate-200">
                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                      (weekday) => (
                        <div
                          key={weekday}
                          className="border-b border-r border-slate-200 bg-slate-50 px-2 py-3 text-center text-xs font-semibold uppercase tracking-wide text-slate-500"
                        >
                          {weekday}
                        </div>
                      )
                    )}
                    {paddedCalendarCells.map((cell) => (
                      <div
                        key={cell.key}
                        className="min-h-28 border-b border-r border-slate-200 p-2"
                      >
                        {cell.dateKey && (
                          <>
                            <p className="mb-2 text-sm font-semibold text-slate-700">
                              {cell.day}
                            </p>
                            <div className="space-y-1">
                              {cell.tasks.map((task) => {
                                const overdue = isTaskOverdue(task, todayKey);
                                return (
                                  <button
                                    key={task._id || task.id || task.title}
                                    type="button"
                                    title={`${task.title}${overdue ? " (Overdue)" : ""} (${task.status || "Pending"})`}
                                    aria-label={`Edit ${task.title}${overdue ? ", overdue" : ""}, due ${cell.dateKey}, status ${task.status || "Pending"}`}
                                    onClick={() => handleEditTask(task)}
                                    className={`block w-full truncate rounded-md px-2 py-1 text-left text-xs font-medium ${
                                      overdue
                                        ? "bg-red-100 text-red-700 ring-1 ring-red-300"
                                        : task.status === "Completed"
                                          ? "bg-green-100 text-green-700 line-through"
                                          : task.status === "In Progress"
                                            ? "bg-blue-100 text-blue-700"
                                            : "bg-purple-100 text-purple-700"
                                    }`}
                                  >
                                    {task.title}
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {isTasksLoading ? (
                  <p className="mt-4 text-sm text-slate-500" role="status">
                    Loading tasks...
                  </p>
                ) : tasksError ? (
                  <p className="mt-4 text-sm text-red-600" role="alert">
                    {tasksError}
                  </p>
                ) : !hasScheduledTasksThisMonth ? (
                  <p className="mt-4 text-sm text-slate-500" role="status">
                    No tasks are scheduled for this month. Tasks without due
                    dates are not shown on the calendar.
                  </p>
                ) : null}
              </section>
            )}

            {activePage === "Team" && (
              <section className="space-y-6">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    Team Workspace
                  </h2>
                  <p className="mt-2 text-sm text-slate-500">
                    View workspace task activity and team member information.
                  </p>
                </div>

                {isTasksLoading ? (
                  <p className="text-sm text-slate-500" role="status">
                    Loading workspace task summary...
                  </p>
                ) : tasksError ? (
                  <p className="text-sm text-red-600" role="alert">
                    {tasksError}
                  </p>
                ) : (
                  <div>
                    <h3 className="mb-3 text-sm font-semibold text-slate-500">
                      Workspace task snapshot
                    </h3>
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-4">
                      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                        <p className="text-sm font-medium text-slate-500">
                          Total tasks
                        </p>
                        <p className="mt-3 text-3xl font-bold">
                          {totalTaskCount}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                        <p className="text-sm font-medium text-slate-500">
                          In progress
                        </p>
                        <p className="mt-3 text-3xl font-bold">
                          {inProgressTaskCount}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                        <p className="text-sm font-medium text-slate-500">
                          Completed
                        </p>
                        <p className="mt-3 text-3xl font-bold">
                          {completedTaskCount}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                        <p className="text-sm font-medium text-slate-500">
                          Unassigned tasks
                        </p>
                        <p className="mt-3 text-3xl font-bold">
                          {unassignedTaskCount}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold">Team members</h3>
                      <p className="mt-1 text-sm text-slate-500">
                        Manage workspace member details and roles.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenTeamMemberForm()}
                      className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-purple-700"
                    >
                      <Plus size={16} />
                      Add member
                    </button>
                  </div>

                  {teamMembersSuccess && (
                    <p
                      className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700"
                      role="status"
                    >
                      {teamMembersSuccess}
                    </p>
                  )}

                  {teamMembersError && (
                    <div
                      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3"
                      role="alert"
                    >
                      <p className="text-sm text-red-700">{teamMembersError}</p>
                      <button
                        type="button"
                        onClick={() => void refreshTeamMembers()}
                        disabled={isTeamMembersLoading}
                        className="text-sm font-semibold text-red-700 hover:text-red-900 disabled:opacity-50"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {isTeamMembersLoading ? (
                    <p className="py-8 text-center text-sm text-slate-500" role="status">
                      Loading team members...
                    </p>
                  ) : teamMembers.length === 0 ? (
                    teamMembersError ? null : (
                      <div
                        className="flex flex-col items-center rounded-xl border border-dashed border-slate-200 px-5 py-10 text-center"
                        role="status"
                      >
                        <Users size={28} className="text-slate-400" />
                        <p className="mt-3 text-sm font-semibold text-slate-700">
                          No team members yet.
                        </p>
                        <p className="mt-1 max-w-md text-sm text-slate-500">
                          Add a member to start managing your workspace team.
                        </p>
                      </div>
                    )
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {teamMembers.map((member) => (
                        <li
                          key={member._id}
                          className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-800">
                              {member.name}
                            </p>
                            <p className="truncate text-sm text-slate-500">
                              {member.email}
                            </p>
                            {isTasksLoading ? (
                              <p className="mt-2 text-xs text-slate-400">
                                Loading task counts...
                              </p>
                            ) : tasksError ? (
                              <p className="mt-2 text-xs text-red-600">
                                Task counts unavailable
                              </p>
                            ) : (
                              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                                <span>
                                  {taskCountsByAssignee.get(member._id)?.total ?? 0}{" "}
                                  total
                                </span>
                                <span>
                                  {taskCountsByAssignee.get(member._id)?.completed ?? 0}{" "}
                                  completed
                                </span>
                                <span>
                                  {taskCountsByAssignee.get(member._id)?.inProgress ?? 0}{" "}
                                  in progress
                                </span>
                              </div>
                            )}
                          </div>
                          <span className="w-fit rounded-full bg-purple-50 px-3 py-1 text-xs font-semibold text-purple-700">
                            {member.role}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenTeamMemberForm(member)}
                              disabled={deletingTeamMemberId !== null}
                              aria-label={`Edit ${member.name}`}
                              className="rounded-lg px-3 py-2 text-sm font-medium text-purple-600 hover:bg-purple-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteTeamMember(member)}
                              disabled={deletingTeamMemberId !== null}
                              aria-label={`Delete ${member.name}`}
                              className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Trash2 size={15} />
                              {deletingTeamMemberId === member._id
                                ? "Deleting..."
                                : "Delete"}
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            )}

            {activePage === "Settings" && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                    <Settings size={20} />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold">Settings coming soon</h2>
                    <p className="mt-2 text-sm text-slate-500" role="status">
                      Workspace settings are not available yet.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {(activePage === "Overview" || activePage === "My Tasks") && (
<section
  className={`grid grid-cols-1 gap-6 ${
    activePage === "Overview" ? "xl:grid-cols-3" : ""
  }`}
>
  {/* Recent Tasks */}
  <div
    className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${
      activePage === "Overview" ? "xl:col-span-2" : ""
    }`}
  >
    <div className="mb-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-lg font-bold">
            {activePage === "Overview" ? "Recent Tasks" : "My Tasks"}
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            {activePage === "Overview"
              ? "Keep track of your latest work."
              : "Search, filter, and manage your tasks."}
          </p>
        </div>

        {activePage === "Overview" && (
          <button
            onClick={() => setActivePage("My Tasks")}
            className="self-start text-sm font-semibold text-purple-600 hover:text-purple-800 sm:self-auto"
          >
            View all
          </button>
        )}
      </div>

      <div
        className={`mt-4 grid grid-cols-1 gap-3 ${
          activePage === "My Tasks" ? "sm:grid-cols-3" : "sm:grid-cols-2"
        }`}
      >
        <select
          aria-label="Filter tasks by status"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-purple-300"
        >
          <option value="All Statuses">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="In Progress">In Progress</option>
          <option value="Completed">Completed</option>
        </select>

        <select
          aria-label="Filter tasks by priority"
          value={priorityFilter}
          onChange={(event) => setPriorityFilter(event.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-purple-300"
        >
          <option value="All Priorities">All Priorities</option>
          <option value="Low">Low</option>
          <option value="Medium">Medium</option>
          <option value="High">High</option>
        </select>

        {activePage === "My Tasks" && (
          <select
            aria-label="Filter tasks by project"
            value={projectFilter}
            onChange={(event) => setProjectFilter(event.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-purple-300"
          >
            <option value="All Projects">All Projects</option>
            {projectSummaries.map((project) => (
              <option key={project.name} value={project.name}>
                {project.name}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>

    <div className="overflow-x-auto">
      <table
        className={`w-full ${
          activePage === "My Tasks" ? "min-w-[760px]" : "min-w-[650px]"
        } text-left text-sm`}
      >
        <thead>
          <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
            <th className="pb-4 pr-4 font-medium">Task</th>
            {activePage === "My Tasks" && (
              <th className="pb-4 pr-4 font-medium">Assignee</th>
            )}
            <th className="pb-4 pr-4 font-medium">Priority</th>
            <th className="pb-4 pr-4 font-medium">Status</th>
            <th className="pb-4 pr-4 font-medium">Due date</th>
            <th className="pb-4 font-medium">Actions</th>
          </tr>
        </thead>

        <tbody>
          {isTasksLoading ? (
            <tr>
              <td
                colSpan={activePage === "My Tasks" ? 6 : 5}
                className="py-8 text-center text-slate-500"
              >
                Loading tasks...
              </td>
            </tr>
          ) : tasksError ? (
            <tr>
              <td
                colSpan={activePage === "My Tasks" ? 6 : 5}
                className="py-8 text-center text-red-600"
                role="alert"
              >
                {tasksError}
              </td>
            </tr>
          ) : filteredTasks.length === 0 ? (
            <tr>
              <td
                colSpan={activePage === "My Tasks" ? 6 : 5}
                className="py-8 text-center text-slate-500"
              >
                {activePage === "My Tasks" &&
                projectFilter !== "All Projects" &&
                selectedProjectSummary?.taskCount === 0
                  ? `No tasks are assigned to ${projectFilter} yet. Create a task and assign it to this project.`
                  : tasks.length === 0
                  ? "No tasks yet. Create a task to get started."
                  : "No tasks match your search and filters. Try adjusting them."}
              </td>
            </tr>
          ) : (
            filteredTasks.map((task) => (
            <tr
              key={task._id || task.id || task.title}
              className="border-b border-slate-50 last:border-0 hover:bg-slate-50"
            >
              <td className="py-4 pr-4">
                <p className="font-semibold text-slate-800">
                  {task.title}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {task.project}
                </p>
              </td>

              {activePage === "My Tasks" && (
                <td className="py-4 pr-4 text-slate-500">
                  {getTaskAssigneeId(task) && isTeamMembersLoading
                    ? "Loading..."
                    : getTaskAssigneeName(task, teamMembers)}
                </td>
              )}

              <td className="py-4 pr-4">
                <span
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    task.priority === "High"
                      ? "bg-red-50 text-red-600"
                      : task.priority === "Medium"
                        ? "bg-amber-50 text-amber-700"
                        : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {task.priority}
                </span>
              </td>

              <td className="py-4 pr-4">

<select
  value={task.status || "Pending"}
  onChange={(event) =>
    handleStatusChange(
      task._id || task.id,
      event.target.value
    )
  }
  className={`cursor-pointer rounded-lg border-0 px-2.5 py-1 text-xs font-semibold focus:ring-2 focus:ring-purple-300 ${
    task.status === "Completed"
      ? "bg-green-50 text-green-700"
      : task.status === "In Progress"
      ? "bg-blue-50 text-blue-700"
      : "bg-slate-100 text-slate-600"
  }`}
>
  <option value="Pending">Pending</option>
  <option value="In Progress">In Progress</option>
  <option value="Completed">Completed</option>
</select>

              </td>


<td className="whitespace-nowrap py-4 text-slate-500">
  <div>{formatTaskDueDate(task.dueDate)}</div>
  {activePage === "My Tasks" && isTaskOverdue(task, todayKey) && (
    <span className="mt-1 inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
      Overdue
    </span>
  )}
</td>

              <td className="py-4">
  <div className="flex items-center gap-1">
    <button
      type="button"
      onClick={() => handleEditTask(task)}
      disabled={!(task._id || task.id)}
      aria-label={`Edit ${task.title}`}
      className="rounded-lg px-2 py-1 text-xs font-medium text-purple-600 hover:bg-purple-50 disabled:cursor-not-allowed disabled:opacity-40"
    >
      Edit
    </button>
    <button
      type="button"
      onClick={() => handleDeleteTask(task._id || task.id)}
      disabled={!(task._id || task.id)}
      aria-label={`Delete ${task.title}`}
      title="Delete task"
      className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Trash2 size={16} />
    </button>
  </div>
              </td>

            </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  </div>

  {/* Project Progress */}
  {activePage === "Overview" && (
  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="mb-6">
      <h3 className="text-lg font-bold">Project Progress</h3>
      <p className="mt-1 text-sm text-slate-500">
        Progress across your projects.
      </p>
    </div>

    <div className="space-y-7">
      {isTasksLoading ? (
        <p className="text-sm text-slate-500" role="status">
          Loading project progress...
        </p>
      ) : tasksError ? (
        <p className="text-sm text-red-600" role="alert">
          {tasksError}
        </p>
      ) : (
        projectSummaries.map((project) => (
          <div key={project.name}>
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">{project.name}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {project.category}
                </p>
              </div>

              <span className="text-sm font-bold text-slate-700">
                {project.completionPercentage}%
              </span>
            </div>

            <div
              className="h-2 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label={`${project.name} progress`}
              aria-valuenow={project.completionPercentage}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-full ${project.color}`}
                style={{ width: `${project.completionPercentage}%` }}
              />
            </div>
          </div>
        ))
      )}
    </div>

    <button
      onClick={() => setActivePage("Projects")}
      className="mt-8 w-full rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-600 transition hover:border-purple-300 hover:text-purple-700"
    >
      View all projects
    </button>
  </div>
  )}
</section>
            )}

{/* Weekly Productivity and Recent Activity */}
{activePage === "Overview" && (
<section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
  {/* Weekly Productivity Chart */}
  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-2">
    <div className="mb-6">
      <h3 className="text-lg font-bold">Weekly Productivity</h3>
      <p className="mt-1 text-sm text-slate-500">
        Tasks created each day this week (Monday–Sunday).
      </p>
    </div>

    <div className="h-72 w-full">
      {isTasksLoading ? (
        <div
          className="flex h-full items-center justify-center text-sm text-slate-500"
          role="status"
        >
          Loading weekly task data...
        </div>
      ) : tasksError ? (
        <div
          className="flex h-full items-center justify-center text-sm text-red-600"
          role="alert"
        >
          {tasksError}
        </div>
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={weeklyActivity}
            margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="#e2e8f0"
            />
            <XAxis
              dataKey="day"
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#64748b", fontSize: 12 }}
              dy={10}
            />
            <YAxis
              allowDecimals={false}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "#64748b", fontSize: 12 }}
            />
            <Tooltip
              cursor={{ fill: "#f8fafc" }}
              contentStyle={{
                borderRadius: "12px",
                border: "1px solid #e2e8f0",
              }}
            />
            <Bar
              dataKey="created"
              name="Created"
              fill="#c4b5fd"
              radius={[5, 5, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>

    <div className="mt-4 flex flex-wrap gap-5 text-sm text-slate-500">
      <span className="flex items-center gap-2">
        <span className="h-3 w-3 rounded-sm bg-violet-300" />
        Tasks created
      </span>
    </div>
  </div>

  {/* Recent Activity */}
  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="mb-6">
      <h3 className="text-lg font-bold">Recent Activity</h3>
      <p className="mt-1 text-sm text-slate-500">
        Latest updates from your workspace.
      </p>
    </div>

    <div className="space-y-6">
      {isActivitiesLoading ? (
        <p className="text-sm text-slate-500" role="status">
          Loading recent activity...
        </p>
      ) : activitiesError ? (
        <p className="text-sm text-red-600" role="alert">
          {activitiesError}
        </p>
      ) : activities.length === 0 ? (
        <p className="text-sm text-slate-500">No recent activity yet.</p>
      ) : (
        activities.map((activity) => {
          const { presentation, message, timeLabel } =
            getActivityDisplay(activity);

          return (
            <div key={activity._id} className="flex gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${presentation.color}`}
              >
                {presentation.marker}
              </div>

              <div className="min-w-0">
                <p className="text-sm leading-6 text-slate-600">
                  {message}{" "}
                  <span className="font-semibold text-slate-800">
                    {activity.taskTitle}
                  </span>
                </p>
                <time
                  className="mt-1 block text-xs text-slate-400"
                  dateTime={activity.createdAt}
                >
                  {timeLabel}
                </time>
              </div>
            </div>
          );
        })
      )}
    </div>

    <button className="mt-7 w-full rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-600 transition hover:border-purple-300 hover:text-purple-700">
      View activity
    </button>
  </div>
</section>
)}

          </div>

          {isTaskModalOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
              onClick={handleCloseTaskModal}
            >
              <div
                className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="mb-6 flex items-center justify-between">
                  <div>
                    <h2 className="text-xl font-bold">
                      {editingTaskId ? "Edit Task" : "Create New Task"}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      {editingTaskId
                        ? "Update the task details."
                        : "Add a task to your workspace."}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleCloseTaskModal}
                    className="rounded-lg px-3 py-2 text-slate-500 hover:bg-slate-100"
                  >
                    ✕
                  </button>
                </div>

                <form onSubmit={handleTaskSubmit} className="space-y-4">
                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Task title *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={100}
                      value={formData.title}
                      onChange={(event) =>
                        setFormData({
                          ...formData,
                          title: event.target.value,
                        })
                      }
                      placeholder="e.g. Build login page"
                      className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Description
                    </label>
                    <textarea
                      value={formData.description}
                      onChange={(event) =>
                        setFormData({
                          ...formData,
                          description: event.target.value,
                        })
                      }
                      placeholder="Describe what needs to be done..."
                      rows={3}
                      maxLength={500}
                      className="w-full resize-none rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Project
                    </label>
                    <select
                      value={formData.project}
                      onChange={(event) =>
                        setFormData({
                          ...formData,
                          project: event.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm"
                    >
                      {!projects.some(
                        (project) => project.name === formData.project
                      ) && (
                        <option value={formData.project}>
                          {formData.project}
                        </option>
                      )}
                      <option value="Website Redesign">Website Redesign</option>
                      <option value="TaskFlow App">TaskFlow App</option>
                      <option value="Backend API">Backend API</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="task-assignee"
                      className="mb-1 block text-sm font-medium"
                    >
                      Assignee
                    </label>
                    <select
                      id="task-assignee"
                      value={formData.assignee}
                      disabled={isTeamMembersLoading}
                      onChange={(event) =>
                        setFormData({
                          ...formData,
                          assignee: event.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm disabled:cursor-not-allowed disabled:bg-slate-50"
                    >
                      <option value="">Unassigned</option>
                      {formData.assignee &&
                        !teamMembers.some(
                          (member) => member._id === formData.assignee
                        ) && (
                          <option value={formData.assignee}>
                            Current assignee
                          </option>
                        )}
                      {teamMembers.map((member) => (
                        <option key={member._id} value={member._id}>
                          {member.name} ({member.email})
                        </option>
                      ))}
                    </select>
                    {isTeamMembersLoading ? (
                      <p className="mt-1 text-xs text-slate-500" role="status">
                        Loading team members...
                      </p>
                    ) : teamMembersError ? (
                      <p className="mt-1 text-xs text-red-600" role="alert">
                        {teamMemberFormData.assignee
                          ? "Member list unavailable. Keep or clear the current assignment; retry from Team to select another member."
                          : "Member list unavailable. Save this task unassigned and retry from Team to assign it."}
                      </p>
                    ) : teamMembers.length === 0 ? (
                      <p className="mt-1 text-xs text-slate-500">
                        No team members are available yet.
                      </p>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm font-medium">
                        Priority
                      </label>
                      <select
                        value={formData.priority}
                        onChange={(event) =>
                          setFormData({
                            ...formData,
                            priority: event.target.value,
                          })
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm"
                      >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-sm font-medium">
                        Status
                      </label>
                      <select
                        value={formData.status}
                        onChange={(event) =>
                          setFormData({
                            ...formData,
                            status: event.target.value,
                          })
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm"
                      >
                        <option value="Pending">Pending</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Due date
                    </label>
                    <input
                      type="date"
                      value={formData.dueDate}
                      onChange={(event) =>
                        setFormData({
                          ...formData,
                          dueDate: event.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm"
                    />
                  </div>

                  <div className="flex justify-end gap-3 pt-3">
                    <button
                      type="button"
                      onClick={handleCloseTaskModal}
                      className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50"
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      disabled={isTaskSubmitting}
                      className="rounded-xl bg-purple-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isTaskSubmitting
                        ? editingTaskId
                          ? "Saving..."
                          : "Creating..."
                        : editingTaskId
                          ? "Save Changes"
                          : "Create Task"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {isTeamMemberModalOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
              onClick={handleCloseTeamMemberForm}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="team-member-modal-title"
                className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="mb-6 flex items-center justify-between">
                  <div>
                    <h2
                      id="team-member-modal-title"
                      className="text-xl font-bold"
                    >
                      {editingTeamMemberId ? "Edit Team Member" : "Add Team Member"}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Enter the member’s name, email, and role.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseTeamMemberForm}
                    disabled={isTeamMemberSubmitting}
                    aria-label="Close member form"
                    className="rounded-lg px-3 py-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                  >
                    ✕
                  </button>
                </div>

                <form onSubmit={handleTeamMemberSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="team-member-name"
                      className="mb-1 block text-sm font-medium"
                    >
                      Name *
                    </label>
                    <input
                      id="team-member-name"
                      type="text"
                      required
                      maxLength={100}
                      autoComplete="name"
                      value={teamMemberFormData.name}
                      onChange={(event) =>
                        setTeamMemberFormData((currentData) => ({
                          ...currentData,
                          name: event.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="team-member-email"
                      className="mb-1 block text-sm font-medium"
                    >
                      Email *
                    </label>
                    <input
                      id="team-member-email"
                      type="email"
                      required
                      maxLength={254}
                      autoComplete="email"
                      value={teamMemberFormData.email}
                      onChange={(event) =>
                        setTeamMemberFormData((currentData) => ({
                          ...currentData,
                          email: event.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="team-member-role"
                      className="mb-1 block text-sm font-medium"
                    >
                      Role *
                    </label>
                    <input
                      id="team-member-role"
                      type="text"
                      required
                      maxLength={50}
                      value={teamMemberFormData.role}
                      onChange={(event) =>
                        setTeamMemberFormData((currentData) => ({
                          ...currentData,
                          role: event.target.value,
                        }))
                      }
                      className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
                    />
                  </div>

                  {teamMemberFormError && (
                    <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
                      {teamMemberFormError}
                    </p>
                  )}

                  <div className="flex justify-end gap-3 pt-3">
                    <button
                      type="button"
                      onClick={handleCloseTeamMemberForm}
                      disabled={isTeamMemberSubmitting}
                      className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isTeamMemberSubmitting}
                      className="rounded-xl bg-purple-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isTeamMemberSubmitting
                        ? "Saving..."
                        : editingTeamMemberId
                          ? "Save Changes"
                          : "Add Member"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

        </main>
      </div>
    </div>
  );
}

export default App;

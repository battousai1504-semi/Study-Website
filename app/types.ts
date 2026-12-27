// Shared TypeScript types for StudyFlow

export type Role = "admin" | "learner";
export type Theme = "dark" | "light";
export type View = "home" | "courses" | "members" | "progress" | "course" | "reports" | "settings";
export type CourseTab = "quizzes" | "documents" | "bank";
export type Sharing = "private" | "selected" | "everyone";

export type User = {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  mustChangePassword: boolean;
  hasPassword?: boolean;
};

export type Member = {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  hasGoogle: boolean;
  approval: "approved" | "pending" | "rejected";
  requestNote: string;
  mustChangePassword: boolean;
  isActive: boolean;
  createdAt: string;
  attemptCount: number;
  lastStudyAt: string | null;
};

export type LearnerQuestionReport = {
  id: string;
  status: "open" | "resolved";
  reason: "wrong_answer" | "unclear" | "missing_content" | "explanation" | "other";
  details: string;
  resolutionNote: string;
};

export type Question = {
  id: number;
  prompt: string;
  explanation: string;
  options: string[];
  /** Same order as options. Answers are kept by id, so the owner may reorder options meanwhile. */
  optionIds: number[];
  answers?: number[];
  isMultipleSelect?: boolean;
  sourcePage?: number | null;
  sourceDocumentId?: string | null;
  sourceNumber?: number | null;
  confidence?: number;
  reviewStatus?: "ready" | "needs_review";
  warnings?: string[];
  chapterId?: number | null;
  chapterTitle?: string | null;
  bankQuestionId?: number | null;
  openReportCount?: number;
  /** Editor only: how many other quizzes hold a copy of this bank question. */
  otherQuizCount?: number;
  myReport?: LearnerQuestionReport | null;
};

/** A quiz as listed on a course page. */
export type QuizSummary = {
  id: number;
  courseId: number;
  title: string;
  status: "draft" | "published";
  sourceDocumentId?: string | null;
  kind: "full" | "manual" | "practice";
  durationMinutes: number;
  /** Attempts by other people; only the course owner receives it. */
  attemptCount: number;
  userAttemptCount: number;
  lastScore: number | null;
  lastTotal: number | null;
  importWarningCount: number;
  hasDraft: boolean;
  hasStudyProgress: boolean;
  updatedAt: string;
};

/** A quiz opened to take, study or edit. */
export type Quiz = {
  id: number;
  courseId: number;
  title: string;
  status: "draft" | "published";
  kind: "full" | "manual" | "practice";
  durationMinutes: number;
  sourceDocumentId?: string | null;
  attemptCount: number;
  userAttemptCount: number;
  questionCount: number;
  importWarningCount: number;
  isOwner: boolean;
  /** Questions left out because they are not finished yet. */
  skippedCount: number;
  questions: Question[];
};

export type StudyQuestion = Question & { answers: number[] };
export type StudyQuiz = Omit<Quiz, "questions"> & { questions: StudyQuestion[] };

export type DocumentItem = {
  id: string;
  courseId: number;
  name: string;
  size: number;
  createdAt: string;
  isVisibleToLearners: boolean;
};

export type Chapter = { id: number; courseId: number; title: string; position: number };

export type Course = {
  id: number;
  code: string;
  title: string;
  description: string;
  color: string;
  sharing: Sharing;
  isOwner: boolean;
  ownerName: string | null;
  sharedCount: number;
  isArchived: boolean;
  updatedAt: string;
  lastStudiedAt: string | null;
  documents: DocumentItem[];
  chapters: Chapter[];
  quizzes: QuizSummary[];
};

/** Loaded when a course is opened; quizzes and chapters (0: no chapter) are keyed by id. */
export type CourseCounts = { courseId: number; bankQuestionCount: number; chapters: Record<number, number>; quizzes: Record<number, { questionCount: number; readyCount: number }> };

export type AppData = { courses: Course[]; questionReportCount: number; pendingMemberCount: number };

export type QuizDraft = {
  /** Chosen option ids per question id. */
  answers: Record<number, number[]>;
  flaggedQuestionIds: number[];
  currentIndex: number;
  secondsLeft: number | null;
  attemptId: string | null;
  updatedAt: string;
};

export type UnfinishedWork = {
  quizId: number;
  quizTitle: string;
  courseId: number;
  courseTitle: string;
  color: string;
  mode: "exam" | "study";
  answeredCount: number;
  questionCount: number;
  updatedAt: string;
};

export type ProgressData = {
  summary: {
    attemptCount: number; correctAnswers: number; totalAnswers: number; accuracy: number;
    lastStudyAt: string | null; wrongQuestionCount: number; reportedWrongCount: number;
  };
  /** Only loaded for the progress page, like chapterStats. */
  history?: {
    id: string; score: number; total: number; submittedAt: string; quizId: number; title: string; kind: string;
    courseId: number; courseTitle: string; color: string; canOpen: boolean; isCorrected: boolean;
  }[];
  chapterStats?: { courseId: number; courseTitle: string; color: string; chapterId: number; chapterTitle: string; answered: number; correct: number; accuracy: number }[];
  wrongByCourse: { courseId: number; count: number }[];
  wrongQuestions: {
    questionId: number | null; bankQuestionId: number | null; prompt: string; courseId: number; courseTitle: string; color: string;
    chapterTitle: string; wrongCount: number; lastAnsweredAt: string;
  }[];
  unfinished: UnfinishedWork[];
};

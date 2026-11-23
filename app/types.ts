// Shared TypeScript types for StudyFlow
// Extracted from studyflow-app.tsx for modularity

export type Role = "admin" | "learner";
export type Theme = "dark" | "light";
export type View = "home" | "courses" | "learners" | "progress" | "course" | "reports" | "settings" | "flashcardManager" | "flashcardPlayer";
export type Modal =
  | "new-course"
  | "edit-course"
  | "upload"
  | "new-quiz"
  | "new-learner"
  | "edit-learner"
  | "learner-access"
  | null;

export type User = {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  mustChangePassword: boolean;
};

export type Learner = {
  id: string;
  username: string;
  displayName: string;
  mustChangePassword: boolean;
  isActive: boolean;
  createdAt: string;
  courseAccess: { courseId: number; enrolledAt: string; expiresAt: string | null }[];
};

export type Question = {
  id: number;
  prompt: string;
  explanation: string;
  options: string[];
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
  myReport?: LearnerQuestionReport | null;
};

export type LearnerQuestionReport = {
  id: string;
  status: "open" | "resolved";
  reason: "wrong_answer" | "unclear" | "missing_content" | "explanation" | "other";
  details: string;
  resolutionNote: string;
};

export type Quiz = {
  id: number;
  courseId: number;
  title: string;
  status: "draft" | "published";
  sourceDocumentId?: string | null;
  kind: "full" | "manual" | "practice";
  creatorUsername?: string | null;
  creatorRole?: Role | null;
  durationMinutes: number;
  attemptCount: number;
  userAttemptCount: number;
  questionCount: number;
  importStatus?: "processing" | "review" | "failed" | null;
  importProgress?: number | null;
  importWarningCount?: number | null;
  updatedAt?: string;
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

export type Chapter = {
  id: number;
  courseId: number;
  title: string;
  position: number;
  questionCount: number;
};

export type Course = {
  id: number;
  code: string;
  title: string;
  description: string;
  color: string;
  status: "draft" | "published";
  accessExpiresAt: string | null;
  isArchived?: boolean;
  documents: DocumentItem[];
  chapters: Chapter[];
  bankQuestionCount: number;
  quizzes: Quiz[];
};

export type QuizHistory = {
  id: string;
  score: number;
  total: number;
  submittedAt: string;
  title: string;
  courseId: number;
  learnerName?: string;
  learnerUsername?: string | null;
};

export type AppData = {
  courses: Course[];
  learners: Learner[];
  quizHistory: QuizHistory[];
  questionReportCount?: number;
  questionReportNotificationId?: string | null;
};

export type QuizDraft = {
  answers: Record<number, number[]>;
  flaggedQuestionIds: number[];
  currentIndex: number;
  secondsLeft: number | null;
  updatedAt: string;
};

export type ProgressSummary = {
  attemptCount: number;
  correctAnswers: number;
  totalAnswers: number;
  accuracy: number;
};

export type LearnerProgress = {
  role: "learner";
  summary: ProgressSummary & { lastStudyAt: string | null; wrongQuestionCount: number };
  history: {
    id: string;
    score: number;
    total: number;
    submittedAt: string;
    quizId: number;
    title: string;
    kind: string;
    courseId: number;
    courseTitle: string;
    color: string;
  }[];
  chapterStats: {
    courseId: number;
    courseTitle: string;
    color: string;
    chapterId: number;
    chapterTitle: string;
    answered: number;
    correct: number;
    accuracy: number;
  }[];
  wrongQuestions: {
    questionId: number;
    prompt: string;
    courseId: number;
    courseTitle: string;
    color: string;
    chapterTitle: string;
    wrongCount: number;
    lastAnsweredAt: string;
  }[];
  drafts: {
    quizId: number;
    quizTitle: string;
    courseId: number;
    courseTitle: string;
    answeredCount: number;
    updatedAt: string;
  }[];
};

export type AdminProgress = {
  role: "admin";
  summary: ProgressSummary & { learnerCount: number };
  learnerStats: {
    id: string;
    username: string;
    displayName: string;
    attemptCount: number;
    correctAnswers: number;
    totalAnswers: number;
    accuracy: number;
    lastStudyAt: string | null;
  }[];
  chapterStats: {
    courseId: number;
    courseTitle: string;
    color: string;
    chapterId: number;
    chapterTitle: string;
    answered: number;
    correct: number;
    accuracy: number;
  }[];
};

export type ProgressData = LearnerProgress | AdminProgress;

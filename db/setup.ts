import type { D1DatabaseLike } from "./runtime";

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY NOT NULL, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'learner' CHECK(role IN ('admin','learner')), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS courses (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '#7158e2', status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')), created_by TEXT REFERENCES users(id), position INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS chapters (id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE, title TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS lessons (id INTEGER PRIMARY KEY AUTOINCREMENT, chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', content TEXT NOT NULL DEFAULT '', duration_minutes INTEGER NOT NULL DEFAULT 15, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')), position INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS flashcards (id INTEGER PRIMARY KEY AUTOINCREMENT, lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE, front TEXT NOT NULL, back TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')), position INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS quizzes (id INTEGER PRIMARY KEY AUTOINCREMENT, lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')))`,
  `CREATE TABLE IF NOT EXISTS questions (id INTEGER PRIMARY KEY AUTOINCREMENT, quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE, prompt TEXT NOT NULL, explanation TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS answer_options (id INTEGER PRIMARY KEY AUTOINCREMENT, question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE, content TEXT NOT NULL, is_correct INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS enrollments (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE, enrolled_at TEXT NOT NULL, PRIMARY KEY(user_id, course_id))`,
  `CREATE TABLE IF NOT EXISTS lesson_progress (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE, completed_at TEXT NOT NULL, PRIMARY KEY(user_id, lesson_id))`,
  `CREATE TABLE IF NOT EXISTS flashcard_reviews (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, flashcard_id INTEGER NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE, result TEXT NOT NULL CHECK(result IN ('again','remembered')), reviewed_at TEXT NOT NULL, PRIMARY KEY(user_id, flashcard_id))`,
  `CREATE TABLE IF NOT EXISTS quiz_attempts (id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE, score INTEGER NOT NULL, total INTEGER NOT NULL, submitted_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS quiz_responses (id INTEGER PRIMARY KEY AUTOINCREMENT, attempt_id TEXT NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE, question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE, selected_option_id INTEGER REFERENCES answer_options(id), is_correct INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY NOT NULL, object_key TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, content_type TEXT NOT NULL, created_at TEXT NOT NULL)`,
];

export async function prepareDatabase(db: D1DatabaseLike) {
  for (const statement of schemaStatements) await db.prepare(statement).run();
}

export async function seedLearningContent(db: D1DatabaseLike, adminId: string) {
  const row = await db.prepare("SELECT COUNT(*) AS count FROM courses").first<{ count: number }>();
  if ((row?.count ?? 0) > 0) return;
  const now = new Date().toISOString();
  await db.batch([
    db.prepare("INSERT INTO courses (id, code, title, description, color, status, created_by, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'published', ?, ?, ?, ?)").bind(1, "VL12", "Vật lý 12 — Ôn thi THPT", "Điện xoay chiều, dao động và sóng điện từ", "#7158e2", adminId, 0, now, now),
    db.prepare("INSERT INTO courses (id, code, title, description, color, status, created_by, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'published', ?, ?, ?, ?)").bind(2, "HH12", "Hóa học 12 — Trọng tâm", "Este, kim loại và hóa học hữu cơ", "#ef7f45", adminId, 1, now, now),
    db.prepare("INSERT INTO courses (id, code, title, description, color, status, created_by, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'published', ?, ?, ?, ?)").bind(3, "TA12", "Tiếng Anh — Chinh phục 9+", "Ngữ pháp, từ vựng và chiến thuật đọc hiểu", "#1a9a82", adminId, 2, now, now),
    db.prepare("INSERT INTO chapters (id, course_id, title, position) VALUES (1, 1, 'Chương 1 · Dao động cơ', 0)"),
    db.prepare("INSERT INTO chapters (id, course_id, title, position) VALUES (2, 1, 'Chương 2 · Sóng cơ', 1)"),
    db.prepare("INSERT INTO chapters (id, course_id, title, position) VALUES (3, 2, 'Chương 1 · Este — Lipit', 0)"),
    db.prepare("INSERT INTO chapters (id, course_id, title, position) VALUES (4, 3, 'Unit 1 · Tenses', 0)"),
  ]);
  const lessons = [
    [1, 1, "Dao động điều hòa", "Các đại lượng đặc trưng và phương trình dao động.", 18, "published", 0],
    [2, 1, "Con lắc lò xo", "Chu kỳ, năng lượng và các dạng bài thường gặp.", 22, "published", 1],
    [3, 1, "Con lắc đơn", "Cấu tạo, chu kỳ và ảnh hưởng của gia tốc trọng trường.", 20, "published", 2],
    [4, 2, "Sóng cơ và sự truyền sóng", "Bước sóng, vận tốc và phương trình sóng.", 24, "draft", 0],
    [5, 2, "Giao thoa sóng", "Điều kiện cực đại, cực tiểu và bài toán giao thoa.", 26, "draft", 1],
    [6, 3, "Khái niệm và danh pháp este", "Công thức, danh pháp và tính chất vật lý.", 16, "published", 0],
    [7, 3, "Phản ứng thủy phân", "Thủy phân trong môi trường axit và bazơ.", 19, "draft", 1],
    [8, 4, "Perfect tenses", "Cách dùng và dấu hiệu nhận biết các thì hoàn thành.", 21, "published", 0],
  ] as const;
  for (const lesson of lessons) await db.prepare("INSERT INTO lessons (id, chapter_id, title, summary, content, duration_minutes, status, position) VALUES (?, ?, ?, ?, '', ?, ?, ?)").bind(...lesson).run();
  await db.batch([
    db.prepare("INSERT INTO quizzes (id, lesson_id, title, status) VALUES (1, 1, 'Quiz: Dao động điều hòa', 'published')"),
    db.prepare("INSERT INTO flashcards (lesson_id, front, back, status, position) VALUES (1, ?, ?, 'published', 0)").bind("Chu kỳ của con lắc đơn được tính như thế nào?", "T = 2π√(ℓ/g)"),
    db.prepare("INSERT INTO flashcards (lesson_id, front, back, status, position) VALUES (1, ?, ?, 'published', 1)").bind("Tần số góc của dao động điều hòa là gì?", "ω = 2π/T = 2πf"),
    db.prepare("INSERT INTO flashcards (lesson_id, front, back, status, position) VALUES (1, ?, ?, 'published', 2)").bind("Cơ năng của con lắc lò xo?", "W = ½kA² = ½mω²A²"),
    db.prepare("INSERT INTO flashcards (lesson_id, front, back, status, position) VALUES (1, ?, ?, 'published', 3)").bind("Vận tốc cực đại trong dao động điều hòa?", "vmax = ωA"),
    db.prepare("INSERT INTO flashcards (lesson_id, front, back, status, position) VALUES (1, ?, ?, 'published', 4)").bind("Gia tốc cực đại?", "amax = ω²A"),
  ]);
  const questionData = [
    [1, "Một vật dao động điều hòa có phương trình x = 4cos(2πt + π/3) cm. Chu kỳ dao động là bao nhiêu?", "Từ ω = 2π rad/s, ta có T = 2π/ω = 1 giây.", ["0,5 giây", "1 giây", "2 giây", "4 giây"], 1],
    [2, "Khi vật dao động điều hòa đi qua vị trí cân bằng, đại lượng nào đạt giá trị cực đại?", "Tại vị trí cân bằng, thế năng nhỏ nhất và động năng lớn nhất nên vận tốc đạt cực đại.", ["Li độ", "Gia tốc", "Vận tốc", "Thế năng"], 2],
    [3, "Cơ năng của một vật dao động điều hòa tỉ lệ với đại lượng nào sau đây?", "Cơ năng W = ½mω²A² nên tỉ lệ với bình phương biên độ.", ["Biên độ A", "Bình phương biên độ A²", "Tần số f", "Chu kỳ T"], 1],
  ] as const;
  for (const [id, prompt, explanation, options, answer] of questionData) {
    await db.prepare("INSERT INTO questions (id, quiz_id, prompt, explanation, position) VALUES (?, 1, ?, ?, ?)").bind(id, prompt, explanation, id - 1).run();
    for (let index = 0; index < options.length; index++) await db.prepare("INSERT INTO answer_options (question_id, content, is_correct, position) VALUES (?, ?, ?, ?)").bind(id, options[index], index === answer ? 1 : 0, index).run();
  }
}

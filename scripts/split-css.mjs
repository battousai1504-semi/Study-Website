import fs from 'fs';
import path from 'path';

const globalsCssPath = path.join(process.cwd(), 'app', 'globals.css');
const stylesDir = path.join(process.cwd(), 'app', 'styles');

if (!fs.existsSync(stylesDir)) {
  fs.mkdirSync(stylesDir, { recursive: true });
}

let content = fs.readFileSync(globalsCssPath, 'utf8');

// We will split by comments or known class signatures
const sections = {
  vars: "",
  layout: "",
  auth: "",
  course: "",
  quiz: "",
  admin: "",
  modals: "",
  dashboard: "",
  components: "",
  media: ""
};

// Instead of parsing perfectly, we can do a rough split or just write a simpler CSS
// Actually, it might be better to just let the script do a basic partitioning.
// Since the file is 71KB, let's just use manual string indexing or regex to slice it.

const getSlice = (startStr, endStr) => {
    let start = content.indexOf(startStr);
    if (start === -1) return "";
    let end = endStr ? content.indexOf(endStr, start) : content.length;
    if (end === -1) end = content.length;
    return content.slice(start, end);
};

sections.vars = content.slice(0, content.indexOf('.app-shell {'));
sections.layout = getSlice('.app-shell {', '.stats-grid {');
sections.dashboard = getSlice('.stats-grid {', '.learner-hero {');
sections.dashboard += getSlice('/* v1.5 learning progress */', '/* Readability pass:');
sections.course = getSlice('.learner-hero {', '.learner-table {');
sections.admin = getSlice('.learner-table {', '.question-list {') + getSlice('/* ── Admin Settings ─────────────────────────────────────── */', null);
sections.components = getSlice('.question-list {', '.login-shell {'); 
sections.auth = getSlice('.login-shell {', '.modal-backdrop {');
sections.modals = getSlice('.modal-backdrop {', '.editor-heading {') + getSlice('.practice-modal {', '/* Focused learner quiz workspace */');
sections.quiz = getSlice('.editor-heading {', '@media (max-width: 1050px) {') + getSlice('.question-bank-panel {', '.practice-modal {') + getSlice('/* Focused learner quiz workspace */', '/* v1.5 learning progress */');

// Add the readability pass to layout
sections.layout += getSlice('/* Readability pass: the original MVP used 7–11px labels in many places. */', '/* ── Admin Settings ─────────────────────────────────────── */');
// Add the media queries to layout
sections.layout += getSlice('@media (max-width: 1050px) {', '.question-bank-panel {');
sections.layout += getSlice('@media (max-width: 960px) {', '/* Readability pass:');

for (const [key, text] of Object.entries(sections)) {
    if (text.trim()) {
        fs.writeFileSync(path.join(stylesDir, `${key}.css`), text.trim() + '\n');
    }
}

// Write the new globals.css
const newGlobals = `@import "tailwindcss";
@import "./styles/vars.css";
@import "./styles/layout.css";
@import "./styles/components.css";
@import "./styles/auth.css";
@import "./styles/course.css";
@import "./styles/dashboard.css";
@import "./styles/admin.css";
@import "./styles/modals.css";
@import "./styles/quiz.css";
`;

fs.writeFileSync(globalsCssPath, newGlobals);
console.log("CSS split successfully!");

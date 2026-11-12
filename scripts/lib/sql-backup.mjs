// D1 exports may contain literal NUL bytes from PDF text. SQL importers reject
// those bytes; concatenate char(0) inside the SQL string to preserve the value.
export function portableBackupSql(sql) {
  let state = "normal";
  let encoded = 0;
  const out = [];
  for (let i = 0; i < sql.length; i++) {
    const char = sql[i], next = sql[i + 1];
    if (char === "\0") {
      if (state !== "single") throw new Error("NUL outside a SQL string literal; manual backup inspection required.");
      out.push("'||char(0)||'"); encoded++; continue;
    }
    out.push(char);
    if (state === "line") { if (char === "\n") state = "normal"; continue; }
    if (state === "block") {
      if (char === "*" && next === "/") { out.push(next); i++; state = "normal"; }
      continue;
    }
    if (state !== "normal") {
      const close = state === "single" ? "'" : state === "double" ? '"' : state === "backtick" ? "`" : "]";
      if (char === close) {
        if (next === close && state !== "bracket") { out.push(next); i++; }
        else state = "normal";
      }
      continue;
    }
    if (char === "-" && next === "-") { out.push(next); i++; state = "line"; }
    else if (char === "/" && next === "*") { out.push(next); i++; state = "block"; }
    else if (char === "'") state = "single";
    else if (char === '"') state = "double";
    else if (char === "`") state = "backtick";
    else if (char === "[") state = "bracket";
  }
  return { sql: out.join(""), encoded };
}

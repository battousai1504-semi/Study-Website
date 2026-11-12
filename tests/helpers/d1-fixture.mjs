import assert from "node:assert/strict";

// Mirror D1's parameter limit, atomic batch, and RETURNING result shape.
export function d1Fixture(sqlite) {
  const metrics = { calls: 0, statements: [] };
  function prepare(sql) {
    let bindings = [];
    const execute = () => {
      metrics.statements.push(sql);
      const statement = sqlite.prepare(sql);
      if (/^\s*SELECT|^\s*WITH|\bRETURNING\b|^\s*PRAGMA|^\s*EXPLAIN/i.test(sql)) {
        return { results: statement.all(...bindings), success: true };
      }
      const result = statement.run(...bindings);
      return { results: [], success: true, meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } };
    };
    return {
      bind(...values) {
        assert.ok(values.length <= 100, `D1 permits at most 100 bindings; got ${values.length}`);
        bindings = values;
        return this;
      },
      async first() { metrics.calls++; return execute().results[0] ?? null; },
      async all() { metrics.calls++; return execute(); },
      async run() { metrics.calls++; return execute(); },
      execute,
    };
  }
  const db = {
    prepare,
    async batch(statements) {
      metrics.calls++;
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((statement) => statement.execute());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return { db, metrics, resetMetrics() { metrics.calls = 0; metrics.statements = []; } };
}

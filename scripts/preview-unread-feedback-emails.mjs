import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { chromium } from "playwright";

// Render the actual migration templates locally; never issue credentials or email.
const root = new URL("../", import.meta.url);
const output = new URL("output/validation/unread-feedback/", root);
await mkdir(output, { recursive: true });
const db = new PGlite();
await db.exec(`create table email_templates(key text primary key, description text,
  subject_template text, text_template text, html_template text, updated_at timestamptz);`);
await db.exec(
  await readFile(
    new URL("supabase/migrations/20260422_recreate_new_feedback_email.sql", root),
    "utf8",
  ),
);
const migration = await readFile(
  new URL("supabase/migrations/20261031234944_unread_feedback_followups.sql", root),
  "utf8",
);
await db.exec(migration.slice(migration.indexOf("do $$")));
const { rows } = await db.query(
  "select * from email_templates where key like 'unread_feedback_followup_%' order by key",
);
await db.close();
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const template of rows) {
    const body = template.html_template
      .replaceAll("{{ownerProductName}}", "Sprout Habit")
      .replaceAll("{{feedbackUrl}}", `https://example.test/email-access#token=${"a".repeat(64)}`);
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${template.subject_template.replaceAll("{{ownerProductName}}", "Sprout Habit")}</title><body>${body}</body></html>`;
    await writeFile(new URL(`${template.key}.html`, output), html);
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      const page = await browser.newPage({ viewport });
      await page.setContent(html);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      await page.screenshot({
        path: fileURLToPath(new URL(`${template.key}-${viewport.width}.png`, output)),
      });
      results.push({ template: template.key, width: viewport.width, overflow });
      await page.close();
    }
  }
} finally {
  await browser.close();
}
await writeFile(new URL("results.json", output), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results));
if (results.some((result) => result.overflow)) process.exitCode = 1;

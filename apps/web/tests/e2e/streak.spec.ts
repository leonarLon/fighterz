import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { DEMO, signInViaUi } from "./helpers";

// Foguinho (migration 35). Seed: demo com 12 aulas fixas seguidas; atleta3 com 6 (faltou há 3 semanas).

test("visitante vê o foguinho do aluno dedicado; quem não tem 10 seguidas não mostra", async ({ page }) => {
  await page.goto("/u/demo");
  await expect(page.getByText(/Aluno dedicado · \d+ aulas seguidas/)).toBeVisible();
  await page.goto("/u/atleta3");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(/Aluno dedicado/)).toHaveCount(0);
});

test("aba Check-in: sequência e barra até o foguinho", async ({ page }) => {
  await signInViaUi(page, "atleta3@figtherz.local", "Figtherz123");
  await expect(page).toHaveURL(/\/inicio$/);
  await page.goto("/checkin");
  await expect(page.getByRole("heading", { name: /Sequência: \d+ de 10 aulas/ })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Progresso até o foguinho" })).toBeVisible();

  const fixed = page.getByRole("region", { name: "Minhas aulas fixas" });
  await expect(fixed.getByRole("button", { name: /Faço essa aula\s*: .*Jiu-Jitsu Iniciante/ }).first()).toHaveAttribute("aria-pressed", "true");
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
});

test("demo com foguinho aceso marca e desmarca aula fixa", async ({ page }) => {
  await signInViaUi(page, DEMO.email, DEMO.password);
  await expect(page).toHaveURL(/\/inicio$/);
  await page.goto("/checkin");
  await expect(page.getByRole("heading", { name: /Foguinho aceso: \d+ aulas seguidas/ })).toBeVisible();
  const fixed = page.getByRole("region", { name: "Minhas aulas fixas" });
  // Marca e desmarca uma aula da Tatame Central que ainda não é fixa.
  const muayThai = fixed.getByRole("button", { name: /Faço essa aula\s*: Segunda 07:00/ });
  await expect(muayThai).toHaveAttribute("aria-pressed", "false");
  await muayThai.click();
  await expect(muayThai).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(fixed.getByRole("button", { name: /Faço essa aula\s*: Segunda 07:00/ })).toHaveAttribute("aria-pressed", "true");
  await fixed.getByRole("button", { name: /Faço essa aula\s*: Segunda 07:00/ }).click();
  await expect(fixed.getByRole("button", { name: /Faço essa aula\s*: Segunda 07:00/ })).toHaveAttribute("aria-pressed", "false");
});

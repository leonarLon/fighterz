import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { DEMO, localEnv, signInViaUi } from "./helpers";

// Atividade de todos para o admin (migration 33) e check-in de presença (migration 34).

async function as(browser: Browser, email: string) {
  const context = await browser.newContext({ locale: "pt-BR" });
  const page = await context.newPage();
  await signInViaUi(page, email, "Figtherz123");
  await expect(page).toHaveURL(/\/inicio$/);
  return { context, page };
}

async function apiAs(email: string) {
  const env = localEnv();
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password: "Figtherz123" });
  if (error) throw error;
  return { client, userId: data.user.id };
}

async function expectNoAxeViolations(page: Page) {
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

/** Hora atual em Brasília (UTC-3) e o dia da semana. */
function brasiliaNow() {
  const local = new Date(Date.now() - 3 * 3_600_000);
  return { weekday: local.getUTCDay(), hh: local.getUTCHours(), mm: local.getUTCMinutes() };
}
const pad = (n: number) => String(n).padStart(2, "0");

test.describe("atividade e check-in", () => {
  test.skip(({ isMobile }) => isMobile, "fluxos de várias contas rodam só no desktop");

  test("admin vê posts privados de todos; moderador e usuário comum não", async ({ browser }) => {
    const caption = `Post privado para auditoria ${Date.now().toString(36)}`;
    const demo = await apiAs(DEMO.email);
    const { data: post, error } = await demo.client.from("posts").insert({ author_id: demo.userId, caption, visibility: "private" }).select("id").single();
    expect(error).toBeNull();

    const admin = await as(browser, "admin@figtherz.local");
    await admin.page.goto(`/admin/atividade?q=${encodeURIComponent(caption)}`);
    const item = admin.page.getByRole("listitem").filter({ hasText: caption });
    await expect(item).toBeVisible();
    await expect(item).toContainText("Só eu");
    await expectNoAxeViolations(admin.page);
    await admin.page.getByRole("link", { name: "Check-ins" }).click();
    await expect(admin.page.getByRole("heading", { name: "Atividade" })).toBeVisible();
    // A consulta ficou no histórico.
    await admin.page.goto("/admin/historico");
    await expect(admin.page.getByRole("main")).toContainText(/atividade/i);

    // Moderador não tem a tela; usuário comum recebe 404.
    const moder = await as(browser, "moderador@figtherz.local");
    await moder.page.goto("/admin/atividade");
    await expect(moder.page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
    const user = await as(browser, DEMO.email);
    await user.page.goto("/admin/atividade");
    await expect(user.page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();

    await demo.client.from("posts").delete().eq("id", post!.id);
    await Promise.all([admin.context.close(), moder.context.close(), user.context.close()]);
  });

  test("aluno faz check-in na aula de hoje; academia e professor veem a frequência", async ({ browser }) => {
    test.setTimeout(120_000);
    const { weekday, hh, mm } = brasiliaNow();
    test.skip(hh >= 23, "perto da meia-noite a aula de teste mudaria de dia");

    // Aula de hoje na Tatame Central, dada pelo atleta2 (o dono, atleta1, cria pela API).
    const owner = await apiAs("atleta1@figtherz.local");
    const { data: academy } = await owner.client.from("academies").select("id").eq("slug", "tatame-central").single();
    const { data: unit } = await owner.client.from("academy_units").select("id").eq("academy_id", academy!.id).limit(1).single();
    const { data: teacher } = await owner.client.from("profiles").select("id").eq("username", "atleta2").single();
    const { data: art } = await owner.client.from("martial_arts").select("id").eq("slug", "jiu-jitsu").single();
    const name = `Aula check-in ${Date.now().toString(36)}`;
    const start = `${pad(hh)}:${pad(mm)}`;
    const { data: cls, error } = await owner.client
      .from("class_schedules")
      .insert({ academy_id: academy!.id, unit_id: unit!.id, teacher_id: teacher!.id, martial_art_id: art!.id, name, weekday, starts_at: start, ends_at: "23:59" })
      .select("id")
      .single();
    expect(error).toBeNull();

    // Aluno (demo tem vínculo de aluno na Tatame Central) faz o check-in rápido.
    const student = await as(browser, DEMO.email);
    // Aba própria no menu.
    await student.page.getByRole("navigation", { name: "Principal" }).filter({ visible: true }).getByRole("link", { name: "Check-in", exact: true }).click();
    await expect(student.page).toHaveURL(/\/checkin$/);
    const row = student.page.getByRole("listitem").filter({ hasText: name });
    await row.getByRole("button", { name: /Fazer check-in/ }).click();
    await expect(row.getByText("Check-in feito", { exact: true })).toBeVisible();
    const todayList = student.page.getByRole("region", { name: /Hoje: \d+ check-ins?/ });
    await expect(todayList.getByRole("listitem").filter({ hasText: name })).toBeVisible();
    await student.page.reload();
    await expect(student.page.getByRole("listitem").filter({ hasText: name }).getByText("Check-in feito", { exact: true })).toBeVisible();
    await expect(student.page.getByRole("heading", { name: /Esta semana: \d+ treinos?/ })).toBeVisible();
    await expectNoAxeViolations(student.page);

    // Segunda modalidade no mesmo dia: check-in livre, depois desfeito.
    await student.page.getByRole("radio", { name: "Muay Thai" }).check();
    await student.page.getByRole("button", { name: "Fazer check-in agora" }).click();
    await expect(student.page.getByText("Check-in feito. Já está na sua jornada. Bom treino!")).toBeVisible();
    const free = todayList.getByRole("listitem").filter({ hasText: "Muay Thai" }).last();
    await expect(free).toBeVisible();
    await free.getByRole("button", { name: /Desfazer/ }).click();
    await expect(todayList.getByRole("listitem").filter({ hasText: name })).toBeVisible();

    // Academia vê a frequência.
    const ownerUi = await as(browser, "atleta1@figtherz.local");
    await ownerUi.page.goto("/academias/tatame-central/gerenciar#frequencia");
    await expect(ownerUi.page.locator("#frequencia")).toContainText("Atleta Demo");
    // Professor da aula vê.
    const teacherUi = await as(browser, "atleta2@figtherz.local");
    await teacherUi.page.goto("/professor#frequencia");
    await expect(teacherUi.page.getByRole("region", { name: "Frequência nas suas aulas" })).toContainText("Atleta Demo");

    // Limpeza.
    const demoApi = await apiAs(DEMO.email);
    await demoApi.client.from("training_checkins").delete().eq("class_schedule_id", cls!.id);
    await owner.client.from("class_schedules").delete().eq("id", cls!.id);
    await Promise.all([student.context.close(), ownerUi.context.close(), teacherUi.context.close()]);
  });
});

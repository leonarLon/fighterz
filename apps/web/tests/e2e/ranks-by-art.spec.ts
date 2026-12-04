import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser } from "./helpers";

// Regressão (04/12/2026): quem treina Muay Thai via faixa de jiu-jitsu no perfil.
// Cada modalidade mostra a própria graduação: kruang no Muay Thai, corda na Capoeira, faixa no Judô e no Jiu-Jitsu.

async function addArt(page: Page, art: string) {
  // Depois da primeira modalidade, o formulário fica num bloco recolhível.
  const more = page.locator("details", { has: page.locator("summary", { hasText: "Adicionar modalidade" }) });
  if ((await more.count()) > 0 && !(await more.evaluate((d: HTMLDetailsElement) => d.open))) await more.locator("summary").click();
  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: art });
  await page.getByRole("button", { name: "Adicionar modalidade" }).click();
  await expect(page.getByRole("heading", { level: 3, name: art })).toBeVisible();
}

async function register(page: Page, art: string, rank: string, options: string[] | null = null) {
  const details = page.locator("details", { has: page.getByText(`Registrar graduação em ${art}`) });
  await details.locator("summary").click();
  const form = details.locator("form");
  const select = form.getByLabel("Graduação", { exact: true });
  if (options) await expect(select.locator("option")).toHaveText(["Escolha", ...options]);
  await select.selectOption({ label: rank });
  await form.getByLabel("Data da graduação").fill("2026-06-01");
  await form.getByRole("button", { name: "Registrar graduação" }).click();
  await expect(page.getByText(new RegExp(`Graduação atual em ${art}: ${rank.replace(/[()]/g, "\\$&")}\\.`))).toBeVisible();
}

test("perfil mostra kruang no Muay Thai, corda na Capoeira e faixa no Judô e no Jiu-Jitsu", async ({ page }) => {
  test.setTimeout(90_000);
  const user = await createConfirmedUser(page, "graduacoes");
  await page.goto("/jornada");

  await addArt(page, "Muay Thai");
  // Só kruangs da CBMTT na lista (nenhuma faixa de jiu-jitsu).
  await register(page, "Muay Thai", "Kruang Verde e Branco", [
    "Kruang Branco", "Kruang Amarelo", "Kruang Amarelo e Branco", "Kruang Verde", "Kruang Verde e Branco",
    "Kruang Azul", "Kruang Azul e Branco", "Kruang Marrom", "Kruang Marrom e Branco", "Kruang Vermelho",
    "Kruang Vermelho e Branco", "Kruang Preto", "Kruang Preto e Branco (Kru)", "Kruang Prata (Arjarn)",
    "Kruang Ouro (Arjarn Yai)", "Kruang Ouro e Prata",
  ]);
  await addArt(page, "Capoeira");
  await register(page, "Capoeira", "Corda Azul");
  await addArt(page, "Judô");
  await register(page, "Judô", "Faixa Cinza");
  await addArt(page, "Jiu-Jitsu Brasileiro");
  await register(page, "Jiu-Jitsu Brasileiro", "Faixa Azul");

  // Na jornada e no perfil, cada uma no seu formato.
  for (const path of ["/jornada", `/u/${user.username}`]) {
    await page.goto(path);
    const main = page.locator("main");
    await expect(main.locator('[data-rank-style="kruang"]').first()).toContainText("Kruang Verde e Branco");
    await expect(main.locator('[data-rank-style="corda"]').first()).toContainText("Corda Azul");
    await expect(main.locator('[data-rank-style="faixa"]').first()).toContainText("Faixa Cinza");
    await expect(main.locator('[data-rank-style="faixa_ponteira"]').first()).toContainText("Faixa Azul");
    // Nenhuma graduação de Muay Thai ou Capoeira desenhada como faixa.
    await expect(main.locator('[data-rank-style^="faixa"]').filter({ hasText: /Kruang|Corda/ })).toHaveCount(0);
  }
});

test("Muay Thai pela CBMT: escolhe o sistema, registra kruang com ponta e troca só sem graduação", async ({ page }) => {
  test.setTimeout(90_000);
  const user = await createConfirmedUser(page, "cbmt");
  await page.goto("/jornada");

  await page.getByLabel("Modalidade", { exact: true }).selectOption({ label: "Muay Thai" });
  const system = page.getByLabel("Sistema de graduação", { exact: true });
  await expect(system.locator("option")).toHaveText([/^CBMTT/, /^CBMT \(/]);
  await system.selectOption({ label: "CBMT (Confederação Brasileira de Muay Thai · 11 kruangs)" });
  await page.getByRole("button", { name: "Adicionar modalidade" }).click();
  await expect(page.getByRole("heading", { level: 3, name: "Muay Thai" })).toBeVisible();

  // Sem graduação, dá para trocar; a lista de graduações segue o sistema escolhido.
  await expect(page.getByLabel("Sistema de graduação em Muay Thai")).toHaveValue(/.+/);
  await register(page, "Muay Thai", "Kruang Vermelho ponta azul-claro", [
    "Kruang Branco", "Kruang Branco ponta vermelha", "Kruang Vermelho", "Kruang Vermelho ponta azul-claro", "Kruang Azul-claro",
    "Kruang Azul-claro ponta azul-escuro (Monitor)", "Kruang Azul-escuro (Instrutor auxiliar)", "Kruang Azul-escuro ponta preta (Instrutor)",
    "Kruang Preto (Professor)", "Kruang Preto ponta branca (Mestre)", "Kruang Preto ponta branca e vermelha (Grão-mestre)",
  ]);

  // Com graduação registrada, o seletor some e o aviso explica como trocar.
  await expect(page.getByLabel("Sistema de graduação em Muay Thai")).toHaveCount(0);
  await expect(page.getByText(/Sistema de graduação: CBMT\. Para trocar, apague antes/)).toBeVisible();

  // No perfil: kruang com a ponta desenhada e o nome do sistema.
  await page.goto(`/u/${user.username}`);
  const kruang = page.locator("main").locator('[data-rank-style="kruang"]').first();
  await expect(kruang).toContainText("Kruang Vermelho ponta azul-claro");
  await expect(kruang.locator("[data-rank-tip]")).toHaveCount(1);
  await expect(kruang).toContainText("Kruang Vermelho ponta azul-claro · CBMT");
});

test("seed: várias modalidades no perfil, cada uma com a própria graduação", async ({ page }) => {
  await page.goto("/u/atleta13");
  const main = page.locator("main");
  await expect(main.locator('[data-rank-style="kruang"]')).toContainText(["Kruang Vermelho e Branco · CBMTT"]);
  await expect(main.locator('[data-rank-style="faixa"]')).toContainText(["Faixa Verde", "Faixa Preta · 1º Dan"]);

  // Taekwondo: vermelha com a ponta preta (sem listras).
  await page.goto("/u/atleta8");
  const tkd = page.locator("main").locator('[data-rank-style="faixa"]', { hasText: "Faixa Vermelha ponta preta" });
  const belt = tkd.locator("[data-rank-tip]");
  await expect(belt).toHaveCount(1);
  expect(await belt.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe("none");

  // Modalidade sem graduação aparece com a data de início.
  await page.goto("/u/atleta5");
  await expect(page.locator("main").getByText("Desde 10 de janeiro de 2023")).toBeVisible();
});

test("troca de CBMTT para CBMT antes de registrar graduação", async ({ page }) => {
  await createConfirmedUser(page, "troca");
  await page.goto("/jornada");
  await addArt(page, "Muay Thai");
  const switcher = page.getByLabel("Sistema de graduação em Muay Thai");
  await switcher.selectOption({ label: "CBMT (Confederação Brasileira de Muay Thai · 11 kruangs)" });
  await page.getByRole("button", { name: "Trocar sistema" }).click();
  await expect(page.getByText("Sistema trocado.")).toBeVisible();
  const details = page.locator("details", { has: page.getByText("Registrar graduação em Muay Thai") });
  await details.locator("summary").click();
  await expect(details.getByLabel("Graduação", { exact: true }).locator("option")).toContainText(["Kruang Preto (Professor)"]);
  await expect(details.getByLabel("Graduação", { exact: true }).locator("option", { hasText: "Kruang Verde" })).toHaveCount(0);
});

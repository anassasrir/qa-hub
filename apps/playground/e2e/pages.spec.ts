import { chromium, expect, test, type Page } from "@playwright/test";

/** Erreurs JavaScript de la page, pour vérifier qu'aucune page ne casse côté navigateur. */
function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

test.describe("navigation", () => {
  test("la racine mène au tableau de bord, à la marque de la configuration", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page).toHaveTitle("QA Hub Playground");
    await expect(page.getByRole("link", { name: "QA Hub Playground" })).toBeVisible();
    // La page visuelle est désactivée par défaut : absente du menu.
    await expect(page.getByRole("link", { name: "Tests Visuels" })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("une page désactivée répond 404", async ({ page }) => {
    const response = await page.goto("/visual");
    expect(response?.status()).toBe(404);
  });

  test("le menu Runs & historique mène aux trois pages de runs, projet conservé", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/dashboard?project=demo");
    const menu = page.getByRole("navigation").getByRole("button", { name: "Runs & historique" });
    for (const [name, path, title] of [
      ["Historique", "/history", "Historique"],
      ["Comparaison des runs", "/compare", "Comparaison des runs"],
      ["Dernier run", "/details", "Rapport de test"],
    ] as const) {
      await menu.click();
      await page.getByRole("navigation").getByRole("link", { name: new RegExp(`^${name}`) }).click();
      await expect(page).toHaveURL(`${path}?project=demo`);
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(menu).toHaveAttribute("aria-expanded", "false");
    }
    // Le générateur Gherkin n'existe plus.
    expect((await page.goto("/generator"))?.status()).toBe(404);
    expect(errors).toEqual([]);
  });
});

test.describe("tableau de bord", () => {
  test("montre l'état de chaque projet puis le détail d'un projet", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/dashboard?env=all");
    await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
    await expect(page.getByText("Site vitrine").first()).toBeVisible();

    await page.getByRole("button", { name: "Boutique", exact: true }).click();
    await expect(page).toHaveURL(/project=demo/);
    await expect(page.getByText("Radar d'instabilité")).toBeVisible();
    await expect(page.getByText("Scénarios en échec")).toBeVisible();
    await expect(page.getByText("Panier › applique un code promo").first()).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe("détail d'un run", () => {
  test("affiche l'erreur, les étapes et la capture d'un test en échec", async ({ page, request }) => {
    const errors = trackErrors(page);
    await page.goto("/details?project=demo");
    await expect(page.getByRole("heading", { name: "Rapport de test" })).toBeVisible();
    await page.getByText("Panier › applique un code promo").first().click();
    await expect(page.getByText(/Expected: "45,00 €"/).first()).toBeVisible();
    await expect(page.getByText("remplir le formulaire").first()).toBeVisible();

    const capture = page.locator('img[src*="/api/attachments/"]').first();
    await expect(capture).toBeVisible();
    const src = await capture.getAttribute("src");
    const file = await request.get(src!);
    expect(file.status()).toBe(200);
    expect(file.headers()["content-type"]).toBe("image/png");
    expect(errors).toEqual([]);
  });
});

test.describe("historique et comparaison", () => {
  test("liste les runs du projet et compare deux runs", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/history?project=demo");
    await expect(page.getByText("21 exécutions enregistrées")).toBeVisible();

    await page.goto("/compare?project=demo");
    await expect(page.getByRole("heading", { name: "Comparaison des runs" })).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe("plan de test, bugs et qualité", () => {
  test("le plan de test liste les cas exécutés par la CI", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/testplan?project=demo");
    await expect(page.getByRole("heading", { name: "Plan de test" })).toBeVisible();
    await page.getByRole("button", { name: "Tout déplier" }).click();
    await expect(page.getByText("Paiement › carte acceptée").first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("la page bugs montre les indicateurs et le test lié au bug ouvert", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/bugs?project=demo");
    await expect(page.getByText("Bugs ouverts")).toBeVisible();
    const bug = page.getByRole("listitem").filter({ hasText: "Le code promo n'est plus appliqué au total" });
    await expect(bug).toBeVisible();
    await expect(bug.getByText("En cours")).toBeVisible();
    await expect(bug.getByText("Panier › applique un code promo")).toBeVisible();
    await expect(bug.getByRole("link")).toHaveAttribute("href", "https://github.com/acme/demo/issues/101");
    // Les bugs résolus servent au MTTR mais sont masqués par défaut.
    await expect(page.getByText("Le panier se vide après connexion")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("la page qualité montre les quatre mesures de chaque projet", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/quality?project=demo");
    for (const type of ["coverage", "lint", "typecheck", "audit"]) {
      await expect(page.getByTestId(`quality-${type}`)).toBeVisible();
    }
    await expect(page.getByTestId("quality-coverage").getByText("76.6%", { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe("ingestion", () => {
  test("refuse un mauvais secret puis affiche un run envoyé", async ({ page, request }) => {
    const payload = {
      schemaVersion: 1,
      project: "demo",
      provider: "e2e",
      externalRunId: `e2e-${Date.now()}`,
      branch: "feat/e2e",
      startedAt: new Date().toISOString(),
      results: [{ file: "e2e/neuf.spec.ts", title: "Nouveau › test envoyé par l'E2E", status: "passed", browserProject: "chromium" }],
    };
    const refused = await request.post("/api/ingest/runs", { data: payload, headers: { authorization: "Bearer faux" } });
    expect(refused.status()).toBe(401);

    const accepted = await request.post("/api/ingest/runs", { data: payload, headers: { authorization: "Bearer e2e-secret" } });
    expect(accepted.status()).toBe(201);

    await page.goto("/details?project=demo");
    await expect(page.getByText("Nouveau › test envoyé par l'E2E")).toBeVisible();
  });
});

test.describe("design system", () => {
  test("la page /design présente le thème de l'instance puis les autres thèmes", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/design");
    await expect(page.getByRole("heading", { name: "Design system" })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    // Hors menu : page interne.
    await expect(page.getByRole("navigation").getByRole("link", { name: /design/i })).toHaveCount(0);

    const preview = page.getByTestId("design-preview");
    await expect(preview).toHaveAttribute("data-theme", "classic");
    await page.getByRole("radio", { name: "Sombre" }).click();
    await expect(preview).toHaveAttribute("data-theme", "dark");
    // Les classes neutres existantes suivent le thème : une carte devient sombre.
    const card = preview.getByRole("heading", { name: "Badges de statut" }).locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]");
    await expect(card).toHaveCSS("background-color", "rgb(15, 23, 42)");
    expect(errors).toEqual([]);
  });

  test("le tableau de bord utilise la palette du thème classique", async ({ page }) => {
    await page.goto("/dashboard?project=demo");
    await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
    const passed = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--qa-passed").trim());
    expect(passed).toBe("#76b09a");
  });

  test("le thème choisi sur /design s'applique à toutes les pages et survit au rechargement", async ({ page }) => {
    const errors = trackErrors(page);
    const card = () => page.locator(".bg-white.rounded-2xl").first();
    await page.goto("/design");
    await page.getByRole("radio", { name: "Sombre" }).click();

    await page.getByRole("link", { name: "Tableau de bord" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-qa-theme", "dark");
    await expect(card()).toHaveCSS("background-color", "rgb(15, 23, 42)");

    // Au rechargement, le thème est posé avant l'affichage (pas de passage par le thème clair).
    await page.goto("/history", { waitUntil: "commit" });
    await page.waitForSelector("body > *", { state: "attached" });
    expect(await page.evaluate(() => document.documentElement.getAttribute("data-qa-theme"))).toBe("dark");
    await expect(card()).toHaveCSS("background-color", "rgb(15, 23, 42)");

    await page.goto("/design");
    await expect(page.getByRole("radio", { name: "Sombre" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("radio", { name: /^Instance/ }).click();
    await expect(page.locator("html")).not.toHaveAttribute("data-qa-theme", /.*/);
    await page.goto("/dashboard");
    await expect(card()).toHaveCSS("background-color", "rgb(255, 255, 255)");
    expect(errors).toEqual([]);
  });
});

test.describe("mise en page", () => {
  /** Position du titre, du bas de l'en-tête et du début du contenu : identiques sur toutes les pages. */
  async function measure(page: Page) {
    const header = page.getByTestId("page-header").first();
    await expect(header).toBeVisible();
    const title = await header.getByRole("heading", { level: 1 }).boundingBox();
    const box = await header.boundingBox();
    const content = await header.evaluate((el) => el.nextElementSibling!.getBoundingClientRect().y);
    return {
      titleX: Math.round(title!.x),
      titleY: Math.round(title!.y),
      headerBottom: Math.round(box!.y + box!.height),
      contentY: Math.round(content),
    };
  }

  test("le titre, l'en-tête et le début du contenu restent à la même place sur toutes les pages", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    const withProject = ["/dashboard", "/history", "/compare", "/details", "/testplan", "/bugs", "/quality"];
    const positions: Record<string, string> = {};
    const selectors: Record<string, string> = {};
    for (const path of [...withProject, "/design"]) {
      await page.goto(withProject.includes(path) ? `${path}?project=demo` : path);
      positions[path] = JSON.stringify(await measure(page));
      if (withProject.includes(path)) {
        const selector = await page.getByTestId("page-header").first().getByRole("button", { name: "Tous les projets" }).boundingBox();
        selectors[path] = `${Math.round(selector!.x)},${Math.round(selector!.y)}`;
      }
    }
    for (const path of Object.keys(positions)) expect(positions[path], path).toBe(positions["/history"]);
    for (const path of withProject) expect(selectors[path], path).toBe(selectors["/history"]);
  });

  test("la barre de défilement d'une page longue ne décale pas le contenu", async ({ baseURL }) => {
    // Le mode headless masque les barres de défilement : on les réactive, comme sous Windows.
    const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
    try {
      const page = await browser.newPage({ viewport: { width: 1882, height: 800 }, baseURL });
      const xs: Record<string, number> = {};
      for (const path of ["/dashboard", "/history"]) {
        await page.goto(path);
        const title = await page.getByTestId("page-header").first().getByRole("heading", { level: 1 }).boundingBox();
        xs[path] = Math.round(title!.x);
      }
      expect(xs["/history"]).toBe(xs["/dashboard"]);
    } finally {
      await browser.close();
    }
  });
});

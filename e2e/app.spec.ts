import { expect, test, type Page, type TestInfo } from "@playwright/test";

const isPhone = (name: string) => name === "phone";

/** Phone sheet starts small. One ArrowUp reaches the tall sheet, which stays short of the top. */
async function openSheet(page: Page, info: TestInfo) {
  if (!isPhone(info.project.name)) return;
  const slider = page.getByRole("slider", { name: "Sheet height" });
  await slider.press("ArrowUp");
}

async function ready(page: Page) {
  await page.goto("/");
  // The loading overlay disappears once the static bundle is in.
  await expect(page.getByText("Loading the network")).toBeHidden();
  await page.getByRole("button", { name: "Nu mai afișa" }).click();
}

test("startup notice can be closed, joined, or hidden for later launches", async ({ page }) => {
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: /Proiectul se mută pe o nouă arhitectură/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading")).toHaveCount(0);
  await expect(dialog.getByText("🎤🐌")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Alătură-te echipei pe Discord" })).toHaveAttribute(
    "href",
    "https://discord.gg/AeeHD8w92v",
  );
  await dialog.getByRole("button", { name: "Închide" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Nu mai afișa" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByText("Loading the network")).toBeHidden();
  await expect(dialog).toHaveCount(0);
});

test("opens on Explore with search, nearby, and the main navigation", async ({ page }, info) => {
  await ready(page);
  await expect(page.getByRole("application", { name: "Map" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Where to?" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nearby stations" })).toBeVisible();
  await expect(page.getByRole("button", { name: "My location", exact: true })).toBeVisible();
  if (!isPhone(info.project.name)) await expect(page.getByRole("button", { name: "Zoom in" })).toBeVisible();
  await page.getByRole("link", { name: "Routes" }).click();
  await expect(page.getByRole("checkbox", { name: "Route 1", exact: true })).toBeVisible();
});

test("nav is Explore, Lines and Saved on phone and desktop", async ({ page }, info) => {
  await ready(page);
  for (const name of ["Explore", "Routes", "Saved"]) {
    await expect(page.getByRole("link", { name })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "Vehicles" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Stations" })).toHaveCount(0);
  if (isPhone(info.project.name)) await expect(page.getByRole("button", { name: "Settings" })).toBeVisible();
  else await expect(page.getByRole("link", { name: "Settings" })).toBeVisible();
  await page.goto("/stations");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Nearby stations" })).toBeVisible();
});

test("selects several lines and keeps them after a reload", async ({ page }, info) => {
  await ready(page);
  await page.goto("/lines");
  await openSheet(page, info);
  await page.getByRole("checkbox", { name: "Route 1", exact: true }).click();
  await page.getByRole("checkbox", { name: "Route 28", exact: true }).click();
  await page.goto("/");
  const group = page.getByRole("group", { name: "Selected routes" });
  await expect(group.getByRole("checkbox", { name: "Route 1" })).toBeVisible();
  await expect(group.getByRole("checkbox", { name: "Route 28" })).toBeVisible();
  await page.reload();
  await expect(group.getByRole("checkbox", { name: "Route 28" })).toBeVisible();
  // Remove one with a tap.
  await group.getByRole("checkbox", { name: "Route 28" }).click();
  await expect(group.getByRole("checkbox", { name: "Route 28" })).toBeHidden();
});

test("saves a set of lines and reapplies it", async ({ page }, info) => {
  await ready(page);
  await page.goto("/lines");
  await openSheet(page, info);
  await page.getByRole("checkbox", { name: "Route 1", exact: true }).click();
  await page.getByRole("checkbox", { name: "Route 50", exact: true }).click();
  await page.getByRole("button", { name: "Save this selection" }).click();
  await page.getByPlaceholder(/Name, for example/).fill("Commute");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Clear", exact: true }).first().click();
  await page.getByRole("button", { name: "Commute", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("group", { name: "Selected routes" }).getByRole("checkbox")).toHaveCount(2);

  await page.goto("/saved");
  const set = page.getByRole("button", { name: /^Commute/ });
  await expect(set).toBeVisible();
  await page.getByRole("button", { name: "Delete Commute" }).click();
  await expect(set).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(set).toBeVisible();
});

test("search ignores diacritics and opens a stop with arrivals", async ({ page }) => {
  await ready(page);
  await page.keyboard.press("/");
  await expect(page).toHaveURL(/\/search/);
  const input = page.getByRole("searchbox");
  await input.fill("tudor vladimirescu");
  await page.getByRole("button", { name: /Tudor Vladimirescu - Gara/ }).first().click();
  await expect(page).toHaveURL(/\/stop\//);
  await expect(page.getByRole("heading", { name: /Tudor Vladimirescu/ })).toBeVisible();
  await expect(page.getByText(/\d+ min|Now/).first()).toBeVisible();
});

test("tracks a vehicle across screens, then ends the trip", async ({ page }, info) => {
  await ready(page);
  await page.goto("/stop/s3");
  const row = page.getByRole("button", { name: /IS-/ }).first();
  await row.click();
  await expect(page).toHaveURL(/\/vehicle\//);
  await expect(page.getByText(/Speed:/)).toBeVisible();
  await expect(page.getByText("km/h").first()).toBeVisible();
  await expect(page.getByText("Next stops")).toBeVisible();
  await expect(page.getByRole("button", { name: "Follow" })).toBeVisible();
  await page.getByRole("button", { name: "Navigate", exact: true }).click();
  await expect(page.getByRole("button", { name: "Where do you board?" })).toBeVisible();
  await page.getByRole("link", { name: "Routes" }).click();
  await expect(page.getByRole("checkbox", { name: "Route 1", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Active trip" })).toBeVisible();
  await page.getByRole("button", { name: "Active trip" }).click();
  await page.getByRole("button", { name: "Where do you board?" }).click();
  await expect(page.getByRole("searchbox", { name: "Search stops" })).toBeVisible();
  await page.getByRole("list", { name: "Stops" }).getByRole("button").first().click();
  await expect(page.getByText(/stops? away/)).toBeVisible();
  await page.getByRole("button", { name: "Add destination" }).click();
  await page.getByRole("list", { name: "Stops" }).getByRole("button").first().click();
  await expect(page.getByRole("heading", { name: /^To / })).toBeVisible();
  await expect(page.getByRole("button", { name: /Board now|Board in|Board at|Get off/ })).toBeVisible();
  if (isPhone(info.project.name)) await page.getByRole("slider", { name: "Sheet height" }).press("ArrowUp");
  await page.getByRole("button", { name: "End trip" }).click();
  await expect(page.getByRole("button", { name: "Active trip" })).toHaveCount(0);
});

test("searches a place and opens a destination card", async ({ page }) => {
  await page.route("**/api/geocode**", (route) =>
    route.fulfill({
      json: { results: [{ name: "Mall Moldova", label: "Mall Moldova, Iași", lat: 47.157, lon: 27.588 }] },
    }),
  );
  await ready(page);
  await page.getByRole("button", { name: "Where to?" }).click();
  await page.getByRole("searchbox", { name: "Search" }).fill("Moldova");
  await page.getByRole("button", { name: /Mall Moldova/ }).click();
  await expect(page.getByRole("heading", { name: "Mall Moldova" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Use my location" })).toBeVisible();
});

test("favorites persist and show up under Saved", async ({ page }) => {
  await ready(page);
  await page.goto("/stop/s3");
  await page.getByRole("button", { name: "Favorite stops" }).click();
  await page.goto("/saved");
  await expect(page.getByText("Tudor Vladimirescu").first()).toBeVisible();
});

test("line page draws a direction diagram with vehicles", async ({ page }, info) => {
  await ready(page);
  await page.goto("/line/28");
  await openSheet(page, info);
  await expect(page.getByRole("heading", { name: /\d+ buses|No buses/ })).toBeVisible();
  await page.getByRole("radio", { name: /Towards Copou/ }).click();
  await expect(page.getByRole("list", { name: "Stops" }).getByRole("listitem").first()).toBeVisible();
});

test("settings lists the expanded accent colors", async ({ page }) => {
  await ready(page);
  await page.goto("/settings");
  await expect(page.getByRole("radio", { name: "CTP" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Gray" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Navy" })).toBeVisible();
  await expect(page.getByText("System colors")).toHaveCount(0);
});

test("settings: language and theme switch", async ({ page }) => {
  await ready(page);
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Română" }).click();
  await expect(page.getByRole("heading", { name: "Setări" })).toBeVisible();
  await page.getByRole("radio", { name: "Întunecată" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("radio", { name: "Luminoasă" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("phone sheet scrolls to the last settings control", async ({ page }, info) => {
  if (!isPhone(info.project.name)) return;
  await ready(page);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  const last = page.getByRole("switch", { name: "Developer options" });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Navigation" });
  const lastBox = await last.boundingBox();
  const navBox = await nav.boundingBox();
  expect(lastBox).toBeTruthy();
  expect(navBox).toBeTruthy();
  expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(navBox!.y + 1);
  await last.click();
  await expect(last).toHaveAttribute("aria-checked", "true");
});

test("keeps working offline with the last known data", async ({ page, context }) => {
  await ready(page);
  // Wait for the service worker to take control so the shell is cached.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.getByRole("link", { name: "Routes" }).click();
  await expect(page.getByRole("checkbox", { name: "Route 1", exact: true })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/You are offline/)).toBeVisible();
  await expect(page.getByRole("button", { name: "My location", exact: true })).toBeVisible();
  await context.setOffline(false);
});

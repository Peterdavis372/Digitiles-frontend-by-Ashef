import { expect, test, type Page } from '@playwright/test';
import { isMobile, main } from './helpers';

const PROFILE = '/en/dealers/probity';
const cards = (page: Page) => main(page).getByTestId('catalogue-grid').getByTestId('product-card');
const chips = (page: Page) => main(page).getByTestId('category-chips').getByRole('button');
const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Probity vendor profile and catalogue', () => {
  test('profile loads with "All" chip selected, 24 cards and a fixed-size first row', async ({ page }) => {
    await page.goto(PROFILE);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Probity Ceramic LLP');
    const all = chips(page).first();
    await expect(all).toHaveText(/^All \(\d+\)$/);
    await expect(all).toHaveAttribute('aria-pressed', 'true');
    await expect(cards(page)).toHaveCount(24);
    const img = cards(page).first().locator('img');
    await expect(img).toHaveAttribute('loading', 'eager');
    await expect(img).toHaveAttribute('width', '400');
    await expect(img).toHaveAttribute('height', '500');
    await expect(cards(page).nth(10).locator('img')).toHaveAttribute('loading', 'lazy');
    await expect(main(page)).not.toContainText(/[\w.+-]+@[\w-]+\.\w+|(\+?880|\b01[3-9])\d{8}/);
    expect(await noHorizontalScroll(page)).toBe(true);
    if (isMobile(page)) {
      const pos = await main(page)
        .getByTestId('category-chips')
        .evaluate((el) => getComputedStyle(el.parentElement!).position);
      expect(pos).toBe('sticky');
    }
  });

  test('chips filter the grid quickly, "All" restores it, and the URL keeps the category', async ({
    page,
  }) => {
    await page.goto(PROFILE);
    await expect(cards(page)).toHaveCount(24);
    const chip = chips(page).nth(1);
    const label = (await chip.innerText()).replace(/\s*\(\d+\)$/, '');
    const count = Number((await chip.innerText()).match(/\((\d+)\)/)![1]);
    // Time from click to the grid changing, measured in the page.
    const ms = await chip.evaluate(
      (btn) =>
        new Promise<number>((resolve) => {
          const grid = document.querySelector('[data-testid="catalogue-grid"]')!;
          const t0 = performance.now();
          new MutationObserver((_, obs) => {
            obs.disconnect();
            requestAnimationFrame(() => resolve(performance.now() - t0));
          }).observe(grid, { childList: true, subtree: true });
          (btn as HTMLButtonElement).click();
        }),
    );
    expect(ms).toBeLessThan(300);
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/category=/);
    await expect(main(page).getByTestId('catalogue-count')).toContainText(`of ${count} products`);
    for (const c of await cards(page).all()) await expect(c).toContainText(label);
    await chips(page).first().click();
    await expect(chips(page).first()).toHaveAttribute('aria-pressed', 'true');
    await expect(page).not.toHaveURL(/category=/);
    await expect(cards(page)).toHaveCount(24);
  });

  test('search by code works, and an unknown term shows the empty state', async ({ page }) => {
    await page.goto(PROFILE);
    const box = main(page).getByTestId('catalogue-search');
    await box.fill('6001');
    await expect(page).toHaveURL(/q=6001/);
    await expect(cards(page).first()).toContainText('6001');
    await box.fill('zzzz-no-such-tile');
    await expect(main(page).getByText('No products match')).toBeVisible();
    await main(page).getByRole('button', { name: 'Clear filters' }).click();
    await expect(cards(page)).toHaveCount(24);
  });

  test('"Load more" appends without moving the scroll position', async ({ page }) => {
    await page.goto(PROFILE);
    const more = main(page).getByTestId('load-more');
    await more.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    await more.click();
    await expect(cards(page)).toHaveCount(48);
    await expect(page).toHaveURL(/n=2/);
    const after = await page.evaluate(() => window.scrollY);
    expect(Math.abs(after - before)).toBeLessThan(4);
    expect(await noHorizontalScroll(page)).toBe(true);
  });

  test('back from a product page restores the filtered list and scroll position', async ({ page }) => {
    await page.goto(PROFILE);
    await chips(page).nth(1).click();
    await main(page).getByTestId('load-more').click();
    await expect(cards(page)).toHaveCount(48);
    const url = page.url();
    const card = cards(page).nth(30);
    await card.scrollIntoViewIfNeeded();
    const y = await page.evaluate(() => window.scrollY);
    await card.getByRole('heading').getByRole('link').click();
    await expect(page).toHaveURL(/\/marketplace\/probity-/);
    await expect(main(page).getByText('Price on request').first()).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(url);
    await expect(cards(page)).toHaveCount(48);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y - 60);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - y)).toBeLessThan(60);
  });

  test('a Probity product appears in the general catalogue through the existing filters', async ({
    page,
  }) => {
    await page.goto('/en/marketplace?brand=Probity%20Ceramic');
    const card = main(page).getByTestId('product-card').first();
    await expect(card).toBeVisible();
    await expect(card).toContainText('Price on request');
    await expect(card.locator('img')).toHaveAttribute('src', /^\/probity\/.+-thumb\.webp$/);
    expect(await noHorizontalScroll(page)).toBe(true);
  });

  test('homepage shows one "Featured from Probity" section with 8 products and View all', async ({
    page,
  }) => {
    await page.goto('/en');
    const section = main(page).locator('section[aria-labelledby="probity-featured-title"]');
    await expect(section.getByRole('heading', { name: 'Featured from Probity' })).toBeVisible();
    await expect(section.getByTestId('product-card')).toHaveCount(8);
    await section.getByRole('link', { name: /View all/ }).click();
    await expect(page).toHaveURL(/\/dealers\/probity/);
    expect(await noHorizontalScroll(page)).toBe(true);
  });
});

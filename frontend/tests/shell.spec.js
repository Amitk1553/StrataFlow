import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('a visitor can register and sign in with the same email and password', async ({ page }) => {
  const email = randomUUID()+'@example.test';
  const password = randomUUID();
  await page.goto('/login');
  await page.getByRole('link',{name:'Sign up'}).click();
  await expect(page.getByRole('heading',{name:'Create account'})).toBeVisible();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Create account'}).click();
  await expect(page.getByText('Account created. Sign in with your email and password.')).toBeVisible();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Assigned packages'})).toBeVisible();
  await expect(page.getByText('No packages assigned.',{exact:false})).toBeVisible();
  await expect(page.locator('.account')).toContainText(email);
});

async function login(page, account) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(account+'@demo.test');
  await page.getByLabel('Password', { exact: true }).fill(process.env.DEMO_PASSWORD || 'StrataFlow-Demo-Only');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Assigned packages' })).toBeVisible();
}

test('sign-in validation, protected entry, password toggle and invalid credentials', async ({ page }) => {
  await page.goto('/workspace/users');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email address').fill('alpha@demo.test');
  const password = page.getByLabel('Password', { exact: true });
  await password.fill('incorrect-password');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(password).toHaveAttribute('type','text');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('form').getByRole('alert')).toHaveText('Invalid email or password.');
});

for (const [account, title, example] of [
  ['beta','My RFIs','PKG-2'], ['engineer1','Inspections','No requests are awaiting inspection in this package.'],
  ['manager','Layer progress','0.800 km'], ['admin','User directory','engineer2@demo.test']
]) {
  test(account+' has its role navigation, real records and a working sign-out', async ({ page, context }) => {
    await login(page, account);
    await expect(page.getByRole('heading', { name: 'PKG-2' })).toBeVisible();
    if (account === 'beta') await expect(page.getByRole('heading', { name:'PKG-1' })).toHaveCount(0);
    const cookie = (await context.cookies()).find(c => c.name === 'strataflow_session');
    expect(cookie.httpOnly).toBe(true);
    await page.getByRole('navigation').getByRole('link', { name: title }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    if (account === 'beta') {
      await expect(page.getByRole('cell', { name: /PKG-2\// }).first()).toBeVisible();
      await page.goto('/workspace/users');
      await expect(page).toHaveURL(/\/workspace\/packages$/);
    } else await expect(page.getByText(example, { exact:true }).first()).toBeVisible();
    await page.reload();
    await page.getByRole('button',{ name:'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/workspace/packages');
    await expect(page).toHaveURL(/\/login$/);
  });
}

test('shows loading while reading and retries a failed read against the real API', async ({ page }) => {
  await login(page,'manager');
  await expect(page.getByRole('heading',{name:'PKG-1'})).toBeVisible();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  // Hold then interrupt one real read at the browser transport boundary.
  await page.route('**/workspace/progress', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    await gate;
    await route.abort('failed');
  });
  await page.getByRole('link',{name:'Layer progress'}).click();
  await expect(page.getByRole('status').filter({hasText:'Loading…'})).toBeVisible();
  release();
  await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
  await page.unroute('**/workspace/progress');
  await page.getByRole('button',{name:'Try again'}).click();
  await expect(page.getByText('0.800 km',{exact:true})).toBeVisible();
});

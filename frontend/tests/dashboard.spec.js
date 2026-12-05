import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

async function login(page, account) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(account+'@demo.test');
  await page.getByLabel('Password',{exact:true}).fill(process.env.DEMO_PASSWORD || 'StrataFlow-Demo-Only');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Assigned packages'})).toBeVisible();
}
const button = (page,name) => page.getByRole('button',{name,exact:true});
const combo = (page,name) => page.getByRole('combobox',{name,exact:true});

test('strip drill-down lists covering RFIs, gaps and overdue inspections',async ({page}) => {
  await login(page,'engineer1');
  await page.goto('/workspace/progress?package=PKG-1');
  await button(page,'GSB 10+000 to 10+500 · Approved').click();
  await expect(page.locator('.strip-detail')).toContainText('PKG-1/GSB/');
  await button(page,'GSB 10+500 to 10+700 · Not started').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.strip-detail')).toContainText('No RFIs on this stretch.');
  await combo(page,'Package').selectOption('PKG-2');
  const stuck = page.locator('section').filter({has:page.getByRole('heading',{name:'Stuck stretches'})});
  await expect(stuck).toContainText('PKG-2/');
  await expect(stuck).toContainText('→');
  await expect(button(page,'Upload plan')).toHaveCount(0);
});

test('admin setup and manager CSV replacement update the chart and delay',async ({page}) => {
  test.setTimeout(90000);
  const suffix = randomUUID().slice(0,8);
  const email = 'site-'+suffix+'@demo.test';
  const code = 'ZZ-F3-'+suffix;
  await login(page,'admin');
  await page.getByRole('link',{name:'User directory'}).click();
  await page.getByLabel('Email address',{exact:true}).fill(email);
  await combo(page,'Account role').selectOption('ENGINEER');
  await page.getByLabel('Password',{exact:true}).fill(randomUUID());
  await button(page,'Create account').click();
  await expect(page.getByRole('cell',{name:email})).toBeVisible();
  await combo(page,'Account').selectOption({label:email});
  await combo(page,'Account role').selectOption('PROJECT_MANAGER');
  await button(page,'Save account').click();
  await expect(page.getByRole('row').filter({has:page.getByRole('cell',{name:email})})).toContainText('Project manager');
  await button(page,'Packages').click();
  await page.getByLabel('New package code').fill(code);
  await page.getByLabel('manager@demo.test',{exact:true}).check();
  await button(page,'Create package').click();
  await expect(combo(page,'Existing package')).toHaveValue(code);
  const membership = page.locator('form').filter({has:button(page,'Save members')});
  await expect(membership.getByLabel('manager@demo.test',{exact:true})).toBeChecked();
  await membership.getByLabel(email,{exact:true}).check();
  await button(page,'Save members').click();
  await expect(page.getByRole('status').filter({hasText:'Changes saved.'})).toBeVisible();
  await button(page,'Layers').click();
  await button(page,'Move GSB earlier').click();
  await button(page,'Save layer order').click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('approved coverage');
  await button(page,'Move GSB later').click();
  await button(page,'Save layer order').click();
  await expect(page.getByRole('status').filter({hasText:'Changes saved.'})).toBeVisible();
  await button(page,'Sign out').click();
  await login(page,'manager');
  await page.goto('/workspace/progress?package='+code);
  const month = new Date();month.setUTCDate(1);month.setUTCMonth(month.getUTCMonth()-1);
  const period = month.toISOString().slice(0,7);
  async function upload(text) {
    await page.getByLabel('Plan CSV').setInputFiles({name:'plan.csv',mimeType:'text/csv',buffer:Buffer.from(text)});
    await button(page,'Upload plan').click();
  }
  await upload('bad header');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('month,layer,km');
  await combo(page,'Chart layer').selectOption({label:'GSB'});
  await page.getByText('Monthly chart values').click();
  for (const km of [3,5]) {
    await upload('month,layer,km\n'+period+',GSB,'+km);
    await expect(page.getByRole('status').filter({hasText:'Saved 1 plan rows'})).toBeVisible();
    const monthly = page.locator('details tr').filter({hasText:period});
    await expect(monthly.locator('td')).toHaveText([period,String(km),'0']);
    const summary = page.getByRole('row').filter({has:page.getByRole('cell',{name:'GSB',exact:true})});
    await expect(summary.locator('td').nth(2)).toHaveText(km.toFixed(3)+' km');
    expect(Number(await summary.locator('td').last().innerText())).toBeGreaterThan(0);
  }
  await expect(page.locator('.recharts-line')).toHaveCount(2);
});

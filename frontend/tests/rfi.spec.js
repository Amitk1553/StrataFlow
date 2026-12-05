import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const password = process.env.DEMO_PASSWORD || 'StrataFlow-Demo-Only';
const api = process.env.FRONTEND_TEST_API_URL || 'http://localhost:3000/api/v1';

async function login(page, account) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(account+'@demo.test');
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Assigned packages'})).toBeVisible();
}

async function packageFixture(request) {
  const auth = await request.post(api+'/auth/login',{data:{email:'admin@demo.test',password}});
  expect(auth.ok()).toBeTruthy();
  const headers = {Authorization:'Bearer '+(await auth.json()).data.token};
  const users = (await (await request.get(api+'/admin/users',{headers})).json()).data;
  const memberIds = users.filter(u => ['alpha','engineer1','engineer2'].includes(u.email.split('@')[0])).map(u => u.id);
  const code = 'ZZ-'+randomUUID().slice(0,8);
  const response = await request.post(api+'/admin/packages',{headers,data:{code,memberIds}});
  expect(response.ok()).toBeTruthy();
  return code;
}

async function create(page,code,layer,start,end) {
  await page.goto('/workspace/rfis?package='+code);
  await page.getByRole('link',{name:'Create RFI'}).click();
  await page.getByRole('combobox',{name:'Layer',exact:true}).selectOption({label:layer});
  await page.getByLabel('Description').fill('Field inspection');
  await page.getByLabel('Start chainage').fill(start);
  await page.getByLabel('End chainage').fill(end);
  await page.getByRole('button',{name:'Save draft'}).click();
  await expect(page.getByRole('button',{name:'Edit draft'})).toBeVisible();
  return page.locator('.rfi-view h2').innerText();
}
const click = (page,name) => page.getByRole('button',{name,exact:true}).click();

test('lists the missing lower-layer stretch and identifies an overlapping RFI', async ({page,request}) => {
  const code = await packageFixture(request);
  await login(page,'alpha');
  await create(page,code,'Subgrade','10+000','10+500');
  await click(page,'Submit for inspection');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Missing approval on 10+000 to 10+500');
  const number = await create(page,code,'Embankment','10+000','10+500');
  await click(page,'Submit for inspection');
  await expect(page.getByText('Submitted for inspection.',{exact:true})).toBeVisible();
  await create(page,code,'Embankment','10+200','10+700');
  await click(page,'Submit for inspection');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Conflict (409)');
  await expect(page.getByRole('main').getByRole('alert')).toContainText(number+' on 10+200 to 10+500');
});

test('mobile inspection, stale decision, partial approval, corrections and final history', async ({page, browser,request,baseURL}) => {
  test.setTimeout(90000);
  const code = await packageFixture(request);
  await login(page,'alpha');
  const number = await create(page,code,'Embankment','10+000','10+500');
  const contractorUrl = page.url();
  await click(page,'Edit draft');
  await page.getByLabel('Description').fill('Corrected field inspection');
  await click(page,'Save changes');
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await click(page,'Submit for inspection');
  await expect(page.getByText('Submitted for inspection.',{exact:true})).toBeVisible();

  const phone = await browser.newContext({baseURL,viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  const engineer = await phone.newPage();
  const peer = await browser.newContext({baseURL});
  try {
    await login(engineer,'engineer1');
    async function inspect(displayNumber) {
      await engineer.goto('/workspace/inspections?package='+code);
      await engineer.getByRole('link',{name:displayNumber,exact:true}).click();
      await click(engineer,'Schedule inspection');
      await click(engineer,'Mark inspected');
      await expect(engineer.getByRole('combobox',{name:'Decision',exact:true})).toBeVisible();
    }
    await inspect(number);
    const other = await peer.newPage();
    await login(other,'engineer2');
    await other.goto(engineer.url());
    await expect(other.getByRole('combobox',{name:'Decision',exact:true})).toBeVisible();
    await engineer.getByRole('combobox',{name:'Decision',exact:true}).selectOption('partial');
    await engineer.getByLabel('Start chainage').fill('10+000');
    await engineer.getByLabel('End chainage').fill('10+300');
    await engineer.getByLabel('Reason for rejection').fill('Recompact the remaining stretch');
    expect(await engineer.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await click(engineer,'Record decision');
    await expect(engineer.getByText('Decision recorded.')).toBeVisible();
    await click(other,'Record decision');
    await expect(other.getByRole('main').getByRole('alert')).toContainText('Conflict (409)');
    await expect(other.getByRole('main').getByRole('alert')).toContainText('partly approved');
    await click(other,'Reload current data');
    await expect(other.locator('.rfi-view h2')).toHaveText(number+'/R1');

    for (const [revision, decision] of [[1,'reject'],[2,'full']]) {
      await page.goto(contractorUrl);
      await expect(page.locator('.revision-summary')).toContainText('10+300 to 10+500');
      await click(page,'Edit draft');
      await page.getByLabel('Description').fill('Reworked stretch '+revision);
      await click(page,'Save changes');
      await click(page,'Resubmit revision');
      await expect(page.getByText('Submitted for inspection.',{exact:true})).toBeVisible();
      await inspect(number+'/R'+revision);
      await engineer.getByRole('combobox',{name:'Decision',exact:true}).selectOption(decision);
      if (decision === 'reject') await engineer.getByLabel('Reason for rejection').fill('Repeat compaction');
      await click(engineer,'Record decision');
      await expect(engineer.getByText('Decision recorded.')).toBeVisible();
    }
    await engineer.goto('/workspace/inspections?package='+code);
    await expect(engineer.getByText('No requests are awaiting inspection in this package.')).toBeVisible();
    await engineer.getByRole('combobox',{name:'View',exact:true}).selectOption('all');
    await engineer.getByRole('link',{name:number+'/R2'}).click();
    await engineer.getByText('Revision and audit history').click();
    const history = engineer.locator('.history');
    await expect(history).toContainText('10+000 to 10+300 · approved');
    await expect(history).toContainText('Repeat compaction');
    await expect(history).toContainText('10+300 to 10+500 · approved');
    await expect(history).toContainText('decide');
  } finally { await peer.close(); await phone.close(); }
});

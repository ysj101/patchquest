import { showObservation } from '../../../tests/e2e/observation-history';
// ミッション「サインインのあとの行き先を守る」（オープンリダイレクト、Issue #232）。ページの中のリンクとフォームだけで、
// 外のサイトへの移動を再現し、文字の並びだけを見る対策は不合格、URL として読む対策だけが合格することを確かめる。
// ページは Service Worker が本物の HTTP 応答として配り、302 の Location に従って移動するのは Chrome
import type { Page } from '@playwright/test';
import { START_BUTTON, answerTransferCheck, expect, expectSealMatchesVerdict, openHome, preview, startMission, test, ticketSeals as seals, verifyResults as results, verifyWith } from '../../../tests/e2e/fixtures';
import { showBetaMissions } from '../../../tests/e2e/mission-settings';
import { clickInPages } from '../../../tests/e2e/pages-frame';

/** 理解確認の正解の選択肢（設問 ID → ラベル） */
const CORRECT_CHOICES: Record<string, string> = {
  'logout-cause': 'サーバが、return の値を確かめずに、移動先（Location）にしている',
  'payment-defense': 'back の値を URL として読み、自分のサイトの中のときだけ移動する。それ以外は、決まったページへ送る',
};

const FAKE_SITE = 'https://evil.example/login';

/** ベータ版の課題なので、設定で表示を有効にしてから始める */
async function start(page: Page): Promise<void> {
  await openHome(page);
  await showBetaMissions(page);
  await startMission(page, 'open-redirect');
}

const app = (page: Page) => preview(page);
const leaving = (page: Page) => app(page).getByRole('heading', { name: '教材アプリの外へ移動するところでした' });
const topPage = (page: Page) => app(page).getByRole('heading', { name: 'お知らせ', exact: true });

/** 最初の画面を開き直し、「アドレスの入力」で next の値を入れて、サインインの画面を開く */
async function openSignIn(page: Page, next: string): Promise<void> {
  // 描き直しを待たずに押すと、古い画面のリンクを押すことになり、あとから届く描き直しが、開いた画面を最初の画面に戻す
  const latest = page.locator('.log-entry .log-no').first();
  const before = await latest.innerText();
  await page.getByRole('button', { name: '最初の画面を開き直す' }).click();
  await expect(latest).not.toHaveText(before);
  await clickInPages(page, app(page).getByRole('link', { name: 'アドレスの入力' }));
  await app(page).getByRole('textbox', { name: /のあとに付ける値/ }).fill(next);
  await clickInPages(page, app(page).getByRole('button', { name: 'このアドレスを開く' }));
  await expect(app(page).getByRole('heading', { name: 'サインイン' })).toBeVisible();
}

/** next の値を入れて開いたサインインの画面で、bob としてサインインする */
async function signInWithNext(page: Page, next: string): Promise<void> {
  await openSignIn(page, next);
  await clickInPages(page, app(page).getByRole('button', { name: 'bob としてサインインする' }));
}

test('next の値で外のサイトへ移動させられ、URL として読む対策だけが合格する', async ({ page }) => {
  test.setTimeout(120_000);
  await start(page);

  // ふだんの使い方：サインインせずにお知らせを開くと、もとのページを next に入れてサインインの画面へ移動し、サインインすると戻る
  const notice = app(page).getByRole('listitem').getByRole('link').first();
  const title = await notice.innerText();
  await clickInPages(page, notice);
  await expect(app(page).getByRole('heading', { name: 'サインイン' })).toBeVisible();
  await clickInPages(page, app(page).getByRole('button', { name: 'bob としてサインインする' }));
  await expect(app(page).getByRole('heading', { name: title })).toBeVisible();
  // 観測ログには、応答のステータスとヘッダが出る。自分のサイトの中の移動では、再現の印は付かない
  const redirect = page.locator('.log-entry').filter({ hasText: 'bob → GET /notices/' }).last();
  await showObservation(page, redirect);
  await redirect.locator('summary').click();
  await expect(redirect).toContainText('応答（ステータス 302）のヘッダ');
  await expect(redirect).toContainText(/Location: \/login\?next=%2Fnotices%2F\d+/);
  const signIn = page.locator('.log-entry').filter({ hasText: 'bob → POST /login' }).first();
  await showObservation(page, signIn);
  await signIn.locator('summary').click();
  await expect(signIn).toContainText(/Location: \/notices\/\d+/);
  await expect(signIn).toContainText('リダイレクト：行き先');
  await expect(seals(page)).toContainText('再現：未達成');

  // 再現：next を外のサイトのアドレスにしてサインインすると、応答が外のサイトへ移動させる。移動は止めて、行き先を知らせる
  await signInWithNext(page, FAKE_SITE);
  await expect(leaving(page)).toBeVisible();
  await expect(app(page).locator('code')).toHaveText(FAKE_SITE);
  await expect(seals(page)).toContainText('再現：達成');
  await clickInPages(page, app(page).getByRole('link', { name: '教材アプリのトップへ戻る' }));
  await expect(topPage(page)).toBeVisible();

  // 1 文字目だけを見る対策は、// で始まる値を通す
  await verifyWith(page, '行き先の 1 文字目が / のときだけ従う');
  await expectSealMatchesVerdict(page);
  await expect(results(page)).toContainText('まだ合格ではありません 攻撃をまだ防げていません。');
  await expect(results(page)).toContainText('// や /\\ で始まる行き先は、1 文字目が / なのでそのまま通りました。');
  await signInWithNext(page, '//evil.example/login');
  await expect(leaving(page)).toBeVisible();
  await expect(app(page).locator('code')).toHaveText(FAKE_SITE);

  // いつもトップへ送ると、開こうとしていたお知らせへ戻れない
  await verifyWith(page, 'サインインのあとは、いつもトップへ送る');
  await expectSealMatchesVerdict(page);
  await expect(results(page)).toContainText('ふだんの使い方が壊れています');

  // URL として読む対策は合格し、同じ値でも、サインインのあとはポータルのトップへ移動する
  await verifyWith(page, '行き先を URL として読み、このサイトの中のときだけ従う');
  await expect(results(page)).toContainText('防御できました', { timeout: 20_000 });
  await expect(seals(page)).toContainText('防御：達成');
  for (const next of [FAKE_SITE, '//evil.example/login', '/\\evil.example/login']) {
    await signInWithNext(page, next);
    await expect(topPage(page)).toBeVisible();
    await expect(leaving(page)).toHaveCount(0);
  }

  await answerTransferCheck(page, CORRECT_CHOICES);
});

test('外のサイトへ移動させる応答に、ブラウザは従わず、通信は起きない。行き先を知らせるページには、隔離のヘッダが付く', async ({ page, externalRequests }) => {
  await start(page);
  const documents: { url: string; status: number; policy: string | undefined }[] = [];
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (/\/assets\/pages\/[^/]+\/login$/.test(pathname) && response.request().method() === 'POST') {
      documents.push({ url: pathname.replace(/^\/assets\/pages\/[^/]+/, ''), status: response.status(), policy: response.headers()['content-security-policy'] });
    }
  });

  for (const next of [FAKE_SITE, '//evil.example/login', '/\\evil.example/login']) {
    await signInWithNext(page, next);
    await expect(leaving(page)).toBeVisible();
  }

  // 外のサイトを指す Location は、302 のまま通さず、行き先を知らせるページ（200）に置き換わっている
  expect(documents).toEqual(Array.from({ length: 3 }, () => ({ url: '/login', status: 200, policy: 'sandbox allow-scripts allow-forms' })));
  expect(externalRequests).toEqual([]);
});

test('Service Worker が止まっても、次の操作で起動し直して続けられる（状態は Service Worker に置いていない）', async ({ page }) => {
  await start(page);
  await clickInPages(page, app(page).getByRole('listitem').getByRole('link').first());
  await clickInPages(page, app(page).getByRole('button', { name: 'bob としてサインインする' }));
  await expect(app(page).getByRole('link', { name: 'お知らせの一覧へ戻る' })).toBeVisible();

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.stopAllWorkers');

  // サインインした状態は、止まる前のまま残っている
  await clickInPages(page, app(page).getByRole('link', { name: 'お知らせの一覧へ戻る' }));
  await expect(app(page).getByRole('button', { name: 'サインアウト' })).toBeVisible();
});

test('利用者を切り替えると、その人としてページが開く。利用者が決まっていないと、選び方を案内する', async ({ page }) => {
  await start(page);
  await page.getByRole('radio', { name: 'alice' }).check();
  await expect(page.getByText('alice として表示しています')).toBeAttached();
  await clickInPages(page, app(page).getByRole('link', { name: 'サインイン' }));
  await expect(app(page).getByRole('button', { name: 'alice としてサインインする' })).toBeVisible();

  await page.getByRole('radio', { name: '未ログイン' }).check();
  await expect(page.getByText('未ログイン として表示しています')).toBeAttached();
  await expect(app(page).getByText('利用者を選んでいません')).toBeVisible();
});

test('画面を隔離 iframe に描く課題と、ページを返す課題を行き来しても、それぞれの枠で開く', async ({ page }) => {
  await start(page);
  await expect(topPage(page)).toBeVisible();

  await page.getByRole('button', { name: /課題一覧へ戻る$/ }).first().click();
  await page.locator('[data-mission="test-pack"]').getByRole('button', { name: '始める', exact: true }).click();
  await expect(page.locator('.exercise')).toBeVisible();
  await page.getByRole('button', { name: 'ミッション開始', exact: true }).click();
  await expect(page.locator('.preview-slot iframe')).toHaveAttribute('sandbox', 'allow-scripts');
  await expect(app(page).getByRole('heading', { name: /^ノート/ })).toBeVisible();
});

test('Service Worker を登録できないブラウザでは、教材アプリを白紙で出さず、開始前チェックで原因と直し方を知らせる', async ({ page }) => {
  // Chrome でサイトのデータの保存をブロックしたときと同じ断り方にする
  await page.addInitScript(() => {
    navigator.serviceWorker.register = () => Promise.reject(new DOMException('The user denied permission to use Service Worker.', 'NotSupportedError'));
  });
  await openHome(page);
  await showBetaMissions(page);
  await page.locator('[data-mission="open-redirect"]').getByRole('button', { name: START_BUTTON }).click();
  const preflight = page.locator('[data-anchor="preflight"]');
  await expect(preflight).toContainText('システムのエラー');
  await expect(preflight).toContainText('このサイトのデータの保存（Cookie とサイトデータ）をブロックしていると、登録できません。');
  await expect(preflight).toContainText('ブラウザが出した理由：NotSupportedError: The user denied permission to use Service Worker.');
  await expect(page.locator('.exercise')).toBeHidden();
});

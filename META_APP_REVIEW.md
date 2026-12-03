# Metaアプリレビュー再申請ガイド

このファイルを撮影と再申請の唯一の手順書として使います。今回再申請するのは `pages_show_list` と `pages_read_engagement` の2権限だけです。承認済みの `instagram_basic`、`instagram_manage_insights`、`instagram_content_publish` は今回の動画では実演しません。

## 1. 撮影前の準備

1. 修正版のフロントエンドとCloud Runをデプロイする。
2. Signal.へログインし、Settingsを開く。
3. `Disconnect Facebook`を押す。Signal.のログインは削除しない。
4. Facebookの「設定とプライバシー → 設定」で、「アプリとウェブサイト」と「ビジネス統合」の両方を確認する。Signal.が表示される場合のみ、Signal.へ以前付与したアクセスを削除する。どちらにも表示されない場合は、この手順をスキップする。
5. Facebookからログアウトする。
6. 撮影用Facebookアカウントが、対象Facebookページを管理でき、そのページにInstagramプロアカウントが接続されていることを確認する。
7. 撮影用FacebookアカウントをMetaアプリの管理者・開発者・テスターのロールから外さない。
8. 普段Facebookを使っている端末・通常ブラウザ・いつもの回線を使う。シークレットウィンドウやVPNは使わない。

動画にパスワード、二要素認証コード、アクセストークン、App Secretを映さないでください。Facebookのパスワード欄は通常どおり伏字表示で入力し、二要素認証コードが表示される場合は後からその部分だけマスクします。

## 2. 撮影する順番

動画はできるだけノーカットで、ブラウザ全体とURLが見える状態で撮影します。

### 00:00–00:15 — Signal.へログイン

- `https://signal-tool.com/login` を開く。
- 提出ノートに記載した審査用アカウントでログインする。
- 英語UIであることを見せる。

字幕例：

> Sign in to Signal using the reviewer credentials provided in the submission notes.

### 00:15–00:45 — 完全なFacebookログインと権限許可

- 左メニューの `Connect Facebook` を開く。
- `Continue with Facebook` を押す。
- Facebookへのログインから許可画面まで省略せずに映す。
- Signal.が要求するすべてのアクセスを許可する。
- Signal.へ戻るところまで映す。

字幕例：

> Signal requests pages_show_list to display managed Pages and pages_read_engagement to read content from the Page selected by the user.

### 00:45–01:10 — `pages_show_list`

- `Select a Facebook Page`に管理可能なページ名とPage IDが表示されることを映す。
- 対象ページの `Select this Page` を押す。
- `Selected Facebook Page`に同じ名前とPage IDが表示されることを映す。

字幕例：

> Signal uses pages_show_list to retrieve and display the Facebook Pages managed by the signed-in user. The user manually selects the Page to connect.

### 01:10–01:35 — `pages_read_engagement`

- `Review Facebook Page Content`を映す。
- 選択したページの投稿ID、本文、作成日時、Facebookリンクが表示されることを映す。
- `Continue to Instagram`を押す。

字幕例：

> Signal uses pages_read_engagement to retrieve recent posts from the selected Page and display them inside the application.

### 01:35–01:55 — Instagram接続完了

- Settingsへ遷移したことを映す。
- Facebook Page名、Page ID、Instagramユーザー名、Instagram User IDを映す。
- Connected状態であることを映す。

字幕例：

> The selected Facebook Page is linked to this Instagram professional account. Signal stores the connection only after the user confirms the Page.

ここで録画を終了します。承認済みのInstagram投稿一覧、Analytics、画像投稿は今回の再審査対象ではないため映しません。

## 3. Submission Notesへ貼る文章

```text
Signal. uses Facebook Login to let a user select a Facebook Page they manage, review content from that selected Page, and connect the Instagram professional account linked to it. This resubmission concerns only pages_show_list and pages_read_engagement. The Instagram permissions used elsewhere in the application have already been approved and are not part of this resubmission.

Reviewer steps:
1. Open https://signal-tool.com/login.
2. Sign in with the reviewer credentials provided in this submission.
3. Open "Connect Facebook" from the left navigation.
4. Click "Continue with Facebook" and complete the full Facebook Login flow. Grant every requested permission.
5. Under "Select a Facebook Page," verify that Signal displays the Pages managed by the signed-in Facebook user. This demonstrates pages_show_list.
6. Click "Select this Page" for the Page linked to the Instagram professional account.
7. Under "Review Facebook Page Content," verify that Signal displays recent posts from the selected Page, including the post ID, message, creation time, and Facebook permalink. This demonstrates pages_read_engagement.
8. Click "Continue to Instagram" and verify the connected Facebook Page name, Page ID, Instagram username, and Instagram User ID in Settings.

If a requested permission is declined or expires, Signal does not complete the connection and displays a "Reconnect Facebook" action. Users can select "Disconnect Facebook" at any time to remove the stored Meta access token and connected data while keeping their Signal login active.
```

## 4. `pages_show_list`へ貼る利用目的

```text
Signal. uses pages_show_list after Facebook Login to retrieve and display the Facebook Pages managed by the authenticated user. The user manually selects the Page linked to the Instagram professional account they want to manage. Signal. displays the Page name and Page ID and uses only the selected Page to complete the connection. This data is not sold or shared with third parties.
```

審査手順：

```text
Sign in to Signal. with the reviewer credentials, open "Connect Facebook," and click "Continue with Facebook." Complete Facebook Login and grant every requested permission. Signal. then displays the Pages returned for the signed-in user under "Select a Facebook Page," including each Page name and Page ID. Click "Select this Page" and verify that the same Page appears under "Selected Facebook Page."
```

## 5. `pages_read_engagement`へ貼る利用目的

```text
Signal. uses pages_read_engagement to retrieve recent posts published by the Facebook Page explicitly selected by the user. Signal. displays the selected Page name and Page ID together with each returned post's ID, message, creation time, and Facebook permalink. The permission also supports resolving the Instagram professional account linked to that Page. Signal. does not publish to or manage the Facebook Page.
```

審査手順：

```text
After completing Facebook Login, select a Page under "Select a Facebook Page." Under "Review Facebook Page Content," verify that Signal displays the selected Page's recent posts, including the post ID, message, creation time, and Facebook permalink. Then click "Continue to Instagram" and verify that Settings displays the same Facebook Page together with its linked Instagram professional account.
```

## 6. 再申請前チェック

- 動画と実際にデプロイされている画面が一致している。
- 動画内のUIはすべて英語になっている。
- Facebookログイン開始前からSignal.へ戻るまで収録されている。
- 権限許可画面を省略していない。
- ページ一覧、ページ選択、ページ投稿表示が明確に映っている。
- Instagram接続完了画面を映したところで録画を終了し、承認済み権限の機能を混ぜていない。
- `pages_show_list`と`pages_read_engagement`のそれぞれへ、対応する動画を添付している。
- Submission Notesに審査用ログイン情報と上記手順を記載している。
- 動画に秘密情報が映っていない。

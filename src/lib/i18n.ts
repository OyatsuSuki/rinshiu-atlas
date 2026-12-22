export const LOCALES = ['zh', 'en', 'de', 'fr', 'ja'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'zh';
export const NON_DEFAULT_LOCALES = ['en', 'de', 'fr', 'ja'] as const;

export const LOCALE_NATIVE_NAMES: Record<Locale, string> = {
  zh: '中文',
  en: 'English',
  de: 'Deutsch',
  fr: 'Français',
  ja: '日本語',
};

export const LOCALE_CODES: Record<Locale, string> = {
  zh: 'ZH',
  en: 'EN',
  de: 'DE',
  fr: 'FR',
  ja: 'JA',
};

export interface LocalizedTextMap {
  zh?: string;
  en?: string;
  de?: string;
  fr?: string;
  ja?: string;
}

export interface ResolvedText {
  text: string;
  resolvedLocale: Locale;
  isFallback: boolean;
}

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

export function formatCatalogNo(catalogNo: number | undefined): string {
  if (catalogNo == null) return '---';
  return String(catalogNo).padStart(3, '0');
}

export function localizePath(basePath: string, locale: Locale): string {
  const [rawPath, query] = basePath.split('?');
  const normalizedPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const pathWithSlash =
    normalizedPath === '/' || normalizedPath.endsWith('/') || /\.[a-z0-9]+$/i.test(normalizedPath)
      ? normalizedPath
      : `${normalizedPath}/`;

  const localized =
    locale === DEFAULT_LOCALE
      ? pathWithSlash
      : pathWithSlash === '/'
        ? `/${locale}/`
        : `/${locale}${pathWithSlash}`;

  return query ? `${localized}?${query}` : localized;
}

export function stripLocalePrefix(pathname: string): { locale: Locale; basePath: string } {
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const match = normalized.match(/^\/(en|de|fr|ja)(\/.*|$)/);
  if (!match) {
    return { locale: DEFAULT_LOCALE, basePath: normalized || '/' };
  }
  const locale = match[1] as Locale;
  const rest = match[2] || '/';
  return { locale, basePath: rest.startsWith('/') ? rest : `/${rest}` };
}

export function resolveLocalizedText(
  map: LocalizedTextMap | undefined,
  locale: Locale,
): ResolvedText | null {
  if (!map) return null;
  const order: Locale[] = [locale, 'en', 'zh', ...LOCALES];
  const seen = new Set<Locale>();

  for (const candidate of order) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    const value = map[candidate]?.trim();
    if (value) {
      return {
        text: value,
        resolvedLocale: candidate,
        isFallback: candidate !== locale,
      };
    }
  }
  return null;
}

/** One row per string, in the order of LOCALES. The type makes a missing language an error. */
const TEXT = {
  siteName: [
    '开放学术文献图谱',
    'Open Academic Literature Atlas',
    'Atlas offener Forschungsliteratur',
    'Atlas des ressources académiques ouvertes',
    'オープン学術文献図譜',
  ],
  siteMetaDescription: [
    '面向多语学术读者的开放文献路标，收录原典数字版、辞书与书信库、开放图书与出版社、数字馆藏、百科与论文检索入口。',
    'Multilingual signpost directory of open scholarly digital editions, lexica, open-access publishers, national digital archives, encyclopedias, and research repositories.',
    'Mehrsprachiges Wegweiser-Verzeichnis für offene digitale Editionen, Wörterbücher, Open-Access-Verlage, digitale Bibliotheken und Forschungsrepositorien.',
    'Répertoire multilingue d’éditions numériques critiques, dictionnaires, éditeurs en libre accès, bibliothèques numériques et archives de recherche.',
    '原典デジタル版、辞典・書簡データベース、オープンアクセス出版社、国立デジタル館蔵、百科・論文リポジトリを束ねる多言語学術文献ディレクトリ。',
  ],
  navCatalog: [
    '目录',
    'Catalog',
    'Katalog',
    'Catalogue',
    '目録',
  ],
  navSubmit: [
    '推荐与报错',
    'Submit / Report',
    'Melden & vorschlagen',
    'Proposer / Signaler',
    '推薦・報告',
  ],
  navAbout: [
    '关于',
    'About',
    'Über',
    'À propos',
    '概要',
  ],
  skyLabel: [
    '天色',
    'Sky',
    'Himmel',
    'Ciel',
    '空の色',
  ],
  skyAuto: [
    '自动',
    'Auto',
    'Automatisch',
    'Automatique',
    '自動',
  ],
  languageSwitchLabel: [
    '切换界面语言',
    'Switch interface language',
    'Oberflächensprache wechseln',
    'Changer la langue de l’interface',
    '表示言語を切替',
  ],
  skipToContent: [
    '跳至正文',
    'Skip to content',
    'Zum Inhalt springen',
    'Aller au contenu',
    '本文へ移動',
  ],
  searchLabel: [
    '检索目录',
    'Search catalog',
    'Katalog durchsuchen',
    'Rechercher dans le catalogue',
    '目録を検索',
  ],
  searchPlaceholder: [
    '检索项目、人物、标准版缩写或关键词',
    'Search projects, authors, abbreviations or keywords',
    'Projekte, Namen, Siglen oder Stichwörter suchen',
    'Rechercher un projet, un nom, un sigle ou un mot-clé',
    'プロジェクト・人名・標準版略号・キーワードを検索',
  ],
  searchInTopicPlaceholder: [
    '在当前主题项目中检索',
    'Search within this topic',
    'In diesem Thema suchen',
    'Rechercher dans ce thème',
    'この主題内で検索',
  ],
  searchClear: [
    '清除检索',
    'Clear search',
    'Suche leeren',
    'Effacer la recherche',
    '検索をクリア',
  ],
  filterButton: [
    '筛选',
    'Filter',
    'Filter',
    'Filtres',
    '絞り込み',
  ],
  chipRemove: ['移除筛选：{label}', 'Remove filter: {label}', 'Filter entfernen: {label}', 'Retirer le filtre : {label}', '絞り込みを解除：{label}'],
  filterClearAll: [
    '清除全部',
    'Clear all',
    'Alle löschen',
    'Tout effacer',
    'すべて解除',
  ],
  filterApplyCount: [
    '查看 {n} 个项目',
    'Show {n} entries',
    '{n} Einträge anzeigen',
    'Afficher {n} notices',
    '{n} 件を表示',
  ],
  filterClose: [
    '关闭',
    'Close',
    'Schließen',
    'Fermer',
    '閉じる',
  ],
  facetKind: [
    '资源形态',
    'Resource Type',
    'Ressourcentyp',
    'Type de ressource',
    '資料形態',
  ],
  facetCapability: [
    '用途功能',
    'Capabilities',
    'Funktionen',
    'Usages',
    '機能・用途',
  ],
  facetLanguage: [
    '文献语种',
    'Source Language',
    'Quellsprache',
    'Langue des textes',
    '収録言語',
  ],
  facetAccess: [
    '访问条件',
    'Access',
    'Zugang',
    'Accès',
    '公開条件',
  ],
  facetSubject: [
    '主题与人物',
    'Topics & Authors',
    'Themen & Personen',
    'Thèmes & auteurs',
    '主題・人名',
  ],
  sortLabel: [
    '排序方式',
    'Sort by',
    'Sortierung',
    'Trier par',
    '並び順',
  ],
  sortCatalogNo: [
    '编目号',
    'Catalog No.',
    'Katalog-Nr.',
    'N° de catalogue',
    '目録番号',
  ],
  sortAlpha: [
    '名称 A–Z',
    'Title A–Z',
    'Name A–Z',
    'Titre A–Z',
    '名称 A–Z',
  ],
  matchReasonAbbrev: [
    '标准版缩写',
    'Standard sigil',
    'Editions-Sigle',
    'Sigle usuel',
    '標準版略号',
  ],
  matchReasonAlias: [
    '别名',
    'Alias',
    'Alias',
    'Variante',
    '別名',
  ],
  fallbackTextNotice: [
    '此段文字为 {lang}',
    'Text shown in {lang}',
    'Text auf {lang}',
    'Texte affiché en {lang}',
    '{lang}で表示中',
  ],
  emptyTooNarrowTitle: [
    '当前筛选条件下没有匹配项目',
    'No entries match the active filters',
    'Keine Einträge für diese Filterkombination',
    'Aucune notice ne correspond à ces filtres',
    '条件に一致する項目がありません',
  ],
  emptyTooNarrowHint: [
    '可以清除部分筛选条件重新查看目录。',
    'Clear one or more filters to broaden the catalog view.',
    'Heben Sie einzelne Filter auf, um den Katalog zu erweitern.',
    'Retirez un ou plusieurs filtres pour élargir la recherche.',
    '絞り込み条件を一部解除してお試しください。',
  ],
  emptyNoMatchTitle: [
    '暂未收录相关项目',
    'Not indexed yet',
    'Noch nicht verzeichnet',
    'Pas encore référencé',
    'まだ収録されていません',
  ],
  emptyNoMatchHint: [
    '如果你知道可靠的开放学术数据库，欢迎提交推荐。',
    'Know a reliable open scholarly database? Recommend it for inclusion.',
    'Kennen Sie eine verlässliche offene Forschungsdatenbank? Schlagen Sie sie vor.',
    'Vous connaissez une ressource académique ouverte fiable ? Proposez-la.',
    '信頼できる公開学術データベースをご存知でしたらご推薦ください。',
  ],
  emptyRecommendAction: [
    '推荐收录',
    'Recommend resource',
    'Ressource vorschlagen',
    'Proposer une ressource',
    '収録を推薦する',
  ],
  detailUsageNotes: [
    '使用与版本说明',
    'Edition & Usage Notes',
    'Editions- & Nutzungshinweise',
    'Notes d’édition et d’usage',
    '版・利用上の注意',
  ],
  detailAbbreviations: [
    '标准版缩写',
    'Standard Sigils',
    'Siglen',
    'Sigles',
    '標準版略号',
  ],
  detailAliases: [
    '其他名称',
    'Also Known As',
    'Weitere Bezeichnungen',
    'Autres noms',
    '別名・表記ゆれ',
  ],
  detailRelatedReading: [
    '相关阅读',
    'Related Reading',
    'Weiterführende Beiträge',
    'Lectures associées',
    '関連論考',
  ],
  detailRelatedItems: [
    '主题相近',
    'On similar topics',
    'Zu ähnlichen Themen',
    'Sur des thèmes proches',
    '主題の近い項目',
  ],
  detailCopyLink: [
    '复制本页链接',
    'Copy record URL',
    'Eintragslink kopieren',
    'Copier le lien de la notice',
    'このページのURLをコピー',
  ],
  detailCopied: [
    '已复制链接',
    'Link copied',
    'Link kopiert',
    'Lien copié',
    'コピーしました',
  ],
  detailReportThisLink: [
    '报告此链接',
    'Report link',
    'Link melden',
    'Signaler ce lien',
    'このリンクを報告',
  ],
  topicEditorialNoteTitle: [
    '辨版与检索提示',
    'Edition & Search Note',
    'Editions- & Suchhinweis',
    'Note d’édition et de recherche',
    '版の選び方・検索メモ',
  ],
  topicBackToAll: [
    '返回全部目录',
    'Back to full catalog',
    'Zum Gesamtkatalog',
    'Retour au catalogue complet',
    '全目録へ戻る',
  ],
  submitPageTitle: [
    '推荐学术资源与问题报告',
    'Recommend a Resource or Report an Issue',
    'Ressource vorschlagen oder Fehler melden',
    'Proposer une ressource ou signaler un lien',
    '学術リソースの推薦・不具合報告',
  ],
  submitPageLead: [
    '无需账号，只需用你熟悉的语言填写核心信息；也欢迎直接在 GitHub 仓库提交 Issue 或 Pull Request 共同维护。',
    'No account required—write in any language you prefer. Co-maintainers may also open Issues or Pull Requests directly on GitHub.',
    'Ohne Anmeldung und in jeder unterstützten Sprache. Beiträge per GitHub-Issue oder Pull Request sind ebenfalls willkommen.',
    'Sans compte et dans la langue de votre choix. Les contributions directes via GitHub (Issue ou PR) sont également bienvenues.',
    'アカウント不要で、書きやすい言語ひとつだけで送信できます。GitHub からの Issue / Pull Request による共同編集も歓迎します。',
  ],
  submitTabNew: [
    '推荐新项目',
    'Recommend Resource',
    'Neues Projekt vorschlagen',
    'Proposer un projet',
    '新規プロジェクトを推薦',
  ],
  submitTabReport: [
    '报告死链或纠错',
    'Report Broken Link',
    'Defekten Link melden',
    'Signaler un problème',
    'リンク切れ・訂正を報告',
  ],
  submitFieldTitle: [
    '项目原名',
    'Original Project Name',
    'Originalname des Projekts',
    'Nom original du projet',
    'プロジェクト原名',
  ],
  submitFieldUrl: [
    '入口网址',
    'Entry URL',
    'URL des Zugangs',
    'URL d’accès',
    '入口 URL',
  ],
  submitFieldSummaryLang: [
    '简介语言',
    'Description Language',
    'Sprache der Beschreibung',
    'Langue de la description',
    '説明の言語',
  ],
  submitFieldSummary: [
    '一句话用途',
    'One-line Purpose',
    'Zweck in einem Satz',
    'Usage en une phrase',
    '一行の用途説明',
  ],
  submitFieldAccess: [
    '访问条件',
    'Access Condition',
    'Zugangsbedingung',
    'Condition d’accès',
    '公開条件',
  ],
  submitFieldNote: [
    '补充说明或版本提示',
    'Additional Notes or Caveats',
    'Zusätzliche Hinweise',
    'Précisions ou remarques',
    '補足・版に関する注意',
  ],
  submitFieldItem: [
    '关联条目编号',
    'Entry ID',
    'Eintrags-ID',
    'Identifiant de notice',
    '対象項目 ID',
  ],
  submitFieldReason: [
    '问题类型',
    'Issue Type',
    'Art des Problems',
    'Type de problème',
    '報告内容',
  ],
  submitReasonBroken: [
    '链接失效或已迁站',
    'Broken or moved URL',
    'Link defekt oder umgezogen',
    'Lien cassé ou déplacé',
    'リンク切れ・移転',
  ],
  submitReasonLogin: [
    '新增登录或收费限制',
    'New paywall or login barrier',
    'Neue Anmeldung oder Bezahlschranke',
    'Nouvelle barrière ou inscription',
    'ログインや課金要件が追加された',
  ],
  submitReasonChanged: [
    '收录范围或名称变化',
    'Scope or title changed',
    'Umfang oder Name geändert',
    'Contenu ou nom modifié',
    '収録範囲や名称が変更された',
  ],
  submitReasonOther: [
    '其他信息纠错',
    'Other correction',
    'Sonstige Korrektur',
    'Autre correction',
    'その他の訂正',
  ],
  submitPublicNoticeBefore: [
    '提交内容将作为',
    'Submissions are posted as a ',
    'Einsendungen werden als ',
    'Votre envoi crée une ',
    '送信内容は',
  ],
  submitPublicNoticeBold: [
    '公开的 GitHub Issue（请勿填写个人信息）',
    'public GitHub Issue (do not include personal data)',
    'öffentliches GitHub-Issue (keine personenbezogenen Daten angeben)',
    'Issue GitHub publique (n’indiquez aucune donnée personnelle)',
    '公開の GitHub Issue（個人情報は記入しないでください）',
  ],
  submitPublicNoticeAfter: [
    '进入待审队列，提交后可在 GitHub 查看处理进度。',
    ' in the review queue so progress remains transparent.',
    ' zur Prüfung eingestellt.',
    ' dans la file de vérification.',
    'として確認待ち一覧に登録されます。',
  ],
  submitButtonNew: [
    '提交推荐',
    'Submit Recommendation',
    'Vorschlag senden',
    'Envoyer la proposition',
    '推薦を送信',
  ],
  submitButtonReport: [
    '提交报告',
    'Submit Report',
    'Meldung senden',
    'Envoyer le signalement',
    '報告を送信',
  ],
  submitSubmitting: [
    '正在提交……',
    'Submitting…',
    'Wird gesendet…',
    'Envoi en cours…',
    '送信中…',
  ],
  submitSuccessTitle: [
    '已提交至审核队列',
    'Submitted to review queue',
    'Zur Prüfung eingereicht',
    'Transmis pour vérification',
    '確認待ち一覧へ登録しました',
  ],
  submitSuccessIssueLink: [
    '查看待审记录 #{n}',
    'View issue #{n}',
    'Issue #{n} ansehen',
    'Voir l’Issue #{n}',
    'Issue #{n} を開く',
  ],
  submitGithubFallbackTitle: [
    '站内提交现在不可用。你填写的内容可以带到 GitHub 提交。',
    'The form is unavailable right now. You can take what you wrote to GitHub.',
    'Das Formular ist gerade nicht verfügbar. Sie können Ihren Text auf GitHub einreichen.',
    'Le formulaire est indisponible pour le moment. Vous pouvez envoyer votre texte sur GitHub.',
    '現在フォームを利用できません。入力内容を GitHub から送信できます。',
  ],
  submitGithubFallbackAction: [
    '前往 GitHub 提交 Issue',
    'Open GitHub Issue',
    'GitHub-Issue öffnen',
    'Ouvrir une Issue GitHub',
    'GitHub Issue を開く',
  ],
  aboutPageTitle: [
    '关于 RINSHIU Atlas',
    'About RINSHIU Atlas',
    'Über RINSHIU Atlas',
    'À propos de RINSHIU Atlas',
    'RINSHIU Atlas について',
  ],
  aboutSelection: [
    '收录原则',
    'Selection criteria',
    'Auswahlkriterien',
    'Critères de sélection',
    '収録方針',
  ],
  aboutCriteria: [
    '优先收录由学术机构、图书馆和出版社维护，有稳定入口、可辨识版本或明确检索范围的资源。引用时请核对原站的版次与页码。',
    'We favor stable resources maintained by scholars, libraries and publishers that identify editions or describe their coverage. Check the source for pagination and edition details before citing.',
    'Wir bevorzugen beständige Angebote aus Forschung, Bibliotheken und Verlagen mit klaren Angaben zur Ausgabe oder zum Bestand. Prüfen Sie vor dem Zitieren Ausgabe und Seitenzahl am Original.',
    'Nous privilégions les ressources stables des institutions scientifiques, bibliothèques et éditeurs qui précisent leur couverture ou leur édition. Avant de citer, vérifiez la pagination et l’édition à la source.',
    '研究機関、図書館、出版社などが継続して管理し、版や検索範囲を明示した資料を優先します。引用の際は原サイトで版とページをご確認ください。',
  ],
  aboutAccess: [
    '部分开放的项目可能只提供部分卷册。需免费注册的项目要先登录，仅索引的项目提供书目线索。具体权限以各入口为准。',
    'Partial access may cover selected volumes only. Free registration requires a login. Indexes provide references only. Check each link for specific limits.',
    'Bei Teilzugang sind etwa einzelne Bände frei. Eine kostenlose Registrierung erfordert eine Anmeldung. Indizes liefern nur Nachweise. Beachten Sie die Hinweise zum jeweiligen Link.',
    'L’accès partiel peut se limiter à certains volumes. Une inscription gratuite implique une connexion. Les index donnent uniquement des références. Consultez les conditions de chaque lien.',
    '一部公開では閲覧できる巻が限られる場合があります。無料登録制ではログインが必要です。索引のみの場合は書誌情報を参照できます。各リンクの条件をご確認ください。',
  ],
  aboutLanguages: [
    '五语与原名',
    'Five languages and original titles',
    'Fünf Sprachen und Originaltitel',
    'Cinq langues et titres originaux',
    '五言語と原題',
  ],
  aboutFallback: [
    '原名保留著录语言。若缺少当前语言的说明，依次查找英文、中文和其他可用译文，方括号标出实际语种。',
    'Titles retain their original language. Missing descriptions fall back to English, then Chinese, then another available language. Brackets identify the language shown.',
    'Originaltitel bleiben erhalten. Fehlt eine Beschreibung, erscheint sie zuerst auf Englisch, dann auf Chinesisch oder in einer weiteren verfügbaren Sprache. Die Sprache steht in eckigen Klammern.',
    'Les titres gardent leur langue d’origine. Si la notice manque, elle apparaît en anglais, à défaut en chinois, puis dans une autre langue disponible. La langue figure entre crochets.',
    '原題は原語で記載します。説明がない場合は英語、中国語、その他の言語の順に表示し、角括弧内に言語を示します。',
  ],
  aboutDownload: [
    '可下载完整目录，或读取适合文本工具的精简清单。',
    'Download the full catalog or a compact list for text processing.',
    'Der vollständige Katalog und eine Kurzliste zur Textverarbeitung stehen zum Download bereit.',
    'Téléchargez le catalogue complet ou une liste abrégée pour le traitement de texte.',
    '全目録とテキスト処理用の簡易一覧をダウンロードできます。',
  ],
  aboutRights: [
    '代码采用 MIT 许可。目录数据可在署名并注明改动后复用。原站文献另有各自的版权条款。',
    'The code uses the MIT license. Credit the catalog and indicate changes when reusing its data. Linked works retain their own terms.',
    'Der Code steht unter der MIT-Lizenz. Bei der Datennutzung sind Quelle und Änderungen anzugeben. Für verlinkte Werke gelten eigene Bedingungen.',
    'Le code est sous licence MIT. Pour réutiliser les données, citez la source et signalez les modifications. Les œuvres liées ont leurs propres conditions.',
    'コードは MIT ライセンスです。目録データの再利用時には出典と変更点を明記してください。リンク先の資料には各サイトの条件が適用されます。',
  ],
  aboutSite: [
    '主站刊登长文，Atlas 提供对应的文献入口。目录检索在浏览器中完成，主题偏好仅保存在本机。',
    'The main site publishes essays. Atlas links to their sources. Searches run in your browser and theme preferences stay on your device.',
    'Die Hauptseite veröffentlicht Essays, Atlas erschließt die Quellen. Die Suche läuft im Browser. Die Farbauswahl bleibt auf dem Gerät.',
    'Le site principal publie des essais. Atlas donne accès aux sources. La recherche se fait dans le navigateur et le thème reste enregistré sur votre appareil.',
    '本サイトでは論考を掲載し、Atlas はその資料への入口を案内します。検索はブラウザ内で行い、配色の設定は端末に保存します。',
  ],
  submitError: [
    '提交未成功，请重试。',
    'Submission failed. Please try again.',
    'Senden fehlgeschlagen. Bitte erneut versuchen.',
    'Échec de l’envoi. Veuillez réessayer.',
    '送信できませんでした。もう一度お試しください。',
  ],
  aboutLead: [
    '一份面向多语学术读者的开放文献路标目录。',
    'A multilingual signpost catalog of open scholarly literature and digital editions.',
    'Ein mehrsprachiger Wegweiser zu offenen akademischen Texteditionen und Sammlungen.',
    'Un répertoire multilingue de ressources et d’éditions académiques ouvertes.',
    '多言語の研究者・学生に向けたオープン学術文献の道標目録。',
  ],
  aboutOpenExportsTitle: [
    '开放数据与 AI 复用',
    'Open Data & AI Reuse',
    'Offene Daten & KI-Nutzung',
    'Données ouvertes & agents IA',
    'オープンデータと AI 連携',
  ],
  aboutLicenseTitle: [
    '开源与数据许可',
    'Code & Data Licenses',
    'Code- & Datenlizenzen',
    'Licences du code et des données',
    'コードおよびデータのライセンス',
  ],
  aboutPrivacyTitle: [
    '隐私与主站关系',
    'Privacy & Relationship to RINSHIU',
    'Datenschutz & Bezug zu RINSHIU',
    'Confidentialité & lien avec RINSHIU',
    'プライバシーと RINSHIU 本館との関係',
  ],
  footerLicense: [
    '代码 MIT · 目录数据 CC BY 4.0',
    'Code MIT · Catalog Data CC BY 4.0',
    'Code MIT · Katalogdaten CC BY 4.0',
    'Code MIT · Données CC BY 4.0',
    'コード MIT · 目録データ CC BY 4.0',
  ],
  notFoundTitle: [
    '未找到对应著录',
    'Record Not Found',
    'Eintrag nicht gefunden',
    'Notice introuvable',
    '該当する書誌が見つかりません',
  ],
  notFoundHint: [
    '该页面可能已移动或尚未收录，你可以返回目录重新检索。',
    'This entry may have moved or has not been indexed yet.',
    'Diese Seite wurde möglicherweise verschoben oder noch nicht aufgenommen.',
    'Cette page a peut-être été déplacée ou n’est pas encore cataloguée.',
    'ページが移動したか、まだ収録されていない可能性があります。',
  ],
  notFoundBack: [
    '返回目录首页',
    'Return to Catalog',
    'Zurück zum Katalog',
    'Retour au catalogue',
    '目録トップへ戻る',
  ],
  siteTagline: [
    'RINSHIU Atlas：开放学术文献图谱',
    'RINSHIU Atlas: open academic sources',
    'RINSHIU Atlas: offene wissenschaftliche Quellen',
    'RINSHIU Atlas : sources savantes en libre accès',
    'RINSHIU Atlas：公開学術文献図譜',
  ],
  skyDawn: [
    '黎明',
    'Dawn',
    'Morgen',
    'Aube',
    '黎明',
  ],
  skyDaylight: [
    '白昼',
    'Day',
    'Tag',
    'Jour',
    '昼',
  ],
  skyTwilight: [
    '黄昏',
    'Dusk',
    'Abend',
    'Soir',
    '黄昏',
  ],
  skyMidnight: [
    '子夜',
    'Midnight',
    'Mitternacht',
    'Minuit',
    '真夜中',
  ],
  homeLead: [
    '{n} 处可以上网查阅的原典、辞书、图书馆与书目。',
    '{n} places online to read original texts and use dictionaries, libraries and bibliographies.',
    '{n} Orte im Netz für Originaltexte, Wörterbücher, Bibliotheken und Bibliografien.',
    '{n} lieux en ligne pour lire les textes originaux et consulter dictionnaires, bibliothèques et bibliographies.',
    '原典・辞典・図書館・書目をオンラインで利用できる {n} の入口。',
  ],
  matrixLabel: [
    '按语种和形态浏览',
    'Browse by language and form',
    'Nach Sprache und Form',
    'Par langue et par forme',
    '言語と形態で見る',
  ],
  matrixHint: [
    '每颗星是一种语言的一类资源，越大收录越多。',
    'Each star is one kind of source in one language. Larger stars hold more.',
    'Jeder Stern steht für eine Quellenart in einer Sprache. Größere Sterne enthalten mehr.',
    'Chaque étoile est un type de source dans une langue. Plus elle est grande, plus il y en a.',
    '星ひとつが、ある言語のある形態の資料。大きいほど収録が多い。',
  ],
  matrixCell: [
    '{lang}，{kind}：{n} 项',
    '{lang}, {kind}: {n}',
    '{lang}, {kind}: {n}',
    '{lang}, {kind} : {n}',
    '{lang}、{kind}：{n} 件',
  ],
  itemsCount: [
    '{n} 项',
    '{n} entries',
    '{n} Einträge',
    '{n} entrées',
    '{n} 件',
  ],
  showPreviews: [
    '显示网站画面',
    'Show previews',
    'Vorschau zeigen',
    'Afficher les aperçus',
    '画面を表示',
  ],
  searchFailed: [
    '检索没有载入，请重试。',
    'Search did not load. Please try again.',
    'Die Suche wurde nicht geladen. Bitte erneut versuchen.',
    'La recherche ne s’est pas chargée. Réessayez.',
    '検索を読み込めませんでした。もう一度お試しください。',
  ],
  catalogNoLabel: [
    '编目号',
    'Catalogue no.',
    'Katalognr.',
    'N° de catalogue',
    '目録番号',
  ],
  opensAt: [
    '打开 {host}',
    'Open {host}',
    '{host} öffnen',
    'Ouvrir {host}',
    '{host} を開く',
  ],
  onlineNow: [
    '此刻 {n} 人在看',
    '{n} people here now',
    'Gerade {n} Personen hier',
    '{n} personnes ici en ce moment',
    'いま {n} 人が閲覧中',
  ],
  required: [
    '必填',
    'required',
    'erforderlich',
    'obligatoire',
    '必須',
  ],
  detailEntries: [
    '全部入口',
    'All links',
    'Alle Links',
    'Tous les liens',
    'すべての入口',
  ],
  detailVerified: [
    '链接核对日期',
    'Links checked on',
    'Links geprüft am',
    'Liens vérifiés le',
    'リンク確認日',
  ],
  submitRateLimited: [
    '今天提交的次数已到上限，请明天再来，或直接在 GitHub 提交。',
    'You have reached today’s limit. Come back tomorrow, or use GitHub.',
    'Das Tageslimit ist erreicht. Bitte morgen wieder versuchen oder GitHub nutzen.',
    'La limite du jour est atteinte. Revenez demain ou passez par GitHub.',
    '本日の上限に達しました。明日もう一度お試しいただくか、GitHub からお送りください。',
  ],
  clear: [
    '清除',
    'Clear',
    'Leeren',
    'Effacer',
    '消去',
  ],
} satisfies Record<string, [zh: string, en: string, de: string, fr: string, ja: string]>;

export type UiDictionary = Record<keyof typeof TEXT, string>;

export const UI_DICT = Object.fromEntries(
  LOCALES.map((locale, i) => [
    locale,
    Object.fromEntries(Object.entries(TEXT).map(([key, row]) => [key, row[i]])),
  ]),
) as Record<Locale, UiDictionary>;

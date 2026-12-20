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

export interface UiDictionary {
  portalCount: string;
  localeCount: string;
  onlineNowLabel: string;
  snapshot: string;
  specimen: string;
  siteImprint: string;
  siteName: string;
  siteSubtitle: string;
  siteTagline: string;
  siteMetaDescription: string;
  navCatalog: string;
  navSubmit: string;
  navAbout: string;
  navMainSite: string;
  navMainSiteLabel: string;
  skyLabel: string;
  skyAuto: string;
  skyDawn: string;
  skyDaylight: string;
  skyTwilight: string;
  skyMidnight: string;
  languageSwitchLabel: string;
  skipToContent: string;
  totalItemsLabel: string;
  allItemsLabel: string;
  matchedItemsLabel: string;
  communitySectionLabel: string;
  searchLabel: string;
  searchPlaceholder: string;
  searchPlaceholderMobile: string;
  searchInTopicPlaceholder: string;
  searchClear: string;
  filterButton: string;
  filterClearAll: string;
  filterClearFilters: string;
  filterApplyCount: string;
  filterClose: string;
  facetKind: string;
  facetCapability: string;
  facetLanguage: string;
  facetAccess: string;
  facetSubject: string;
  facetSubjectSearchPlaceholder: string;
  sortLabel: string;
  sortCatalogNo: string;
  sortAlpha: string;
  sortRelevance: string;
  viewLedger: string;
  viewCards: string;
  groupLabel: string;
  groupKind: string;
  groupSubject: string;
  groupLanguage: string;
  expandAll: string;
  collapseAll: string;
  shelfMore: string;
  resultsMore: string;
  shelfBuddhistIndicIslamic: string;
  shelfSciencePhilology: string;
  shelfHumanities: string;
  shelfGerman: string;
  shelfEnglish: string;
  shelfFrench: string;
  shelfClassical: string;
  shelfEastAsian: string;
  shelfIndicSemitic: string;
  shelfEuropean: string;
  colNo: string;
  colTitle: string;
  colPurpose: string;
  colAccess: string;
  colActions: string;
  visitLink: string;
  viewDetails: string;
  indexOnlyHint: string;
  matchReasonAbbrev: string;
  matchReasonAlias: string;
  fallbackTextNotice: string;
  emptyTooNarrowTitle: string;
  emptyTooNarrowHint: string;
  emptyNoMatchTitle: string;
  emptyNoMatchHint: string;
  emptyRecommendAction: string;
  breadcrumbCatalog: string;
  breadcrumbTopics: string;
  detailPrimaryEntry: string;
  detailPrimaryEntries: string;
  detailOtherEntries: string;
  detailUsageNotes: string;
  detailMetadata: string;
  detailAbbreviations: string;
  detailAliases: string;
  detailRelatedReading: string;
  detailRelatedItems: string;
  detailCopyLink: string;
  detailCopied: string;
  detailReportLink: string;
  detailReportThisLink: string;
  detailOpenLink: string;
  topicEditorialNoteTitle: string;
  topicBackToAll: string;
  topicItemsCountUnit: string;
  submitPageTitle: string;
  submitPageLead: string;
  submitTabNew: string;
  submitTabReport: string;
  submitFieldTitle: string;
  submitFieldUrl: string;
  submitFieldSummaryLang: string;
  submitFieldSummary: string;
  submitFieldAccess: string;
  submitFieldNote: string;
  submitFieldItem: string;
  submitFieldReason: string;
  submitReasonBroken: string;
  submitReasonLogin: string;
  submitReasonChanged: string;
  submitReasonOther: string;
  submitRequired: string;
  submitOptional: string;
  submitPublicNoticeBefore: string;
  submitPublicNoticeBold: string;
  submitPublicNoticeAfter: string;
  submitButtonNew: string;
  submitButtonReport: string;
  submitSubmitting: string;
  submitSuccessTitle: string;
  submitSuccessIssueLink: string;
  submitGithubFallbackTitle: string;
  submitGithubFallbackAction: string;
  aboutPageTitle: string;
  aboutSelection: string;
  aboutCriteria: string;
  aboutAccess: string;
  aboutLanguages: string;
  aboutFallback: string;
  aboutDownload: string;
  aboutRights: string;
  aboutSite: string;
  submitError: string;
  aboutLead: string;
  aboutOpenExportsTitle: string;
  aboutLicenseTitle: string;
  aboutPrivacyTitle: string;
  footerExports: string;
  footerGithub: string;
  footerLicense: string;
  notFoundTitle: string;
  notFoundHint: string;
  notFoundBack: string;
}

export const UI_DICT: Record<Locale, UiDictionary> = {
  zh: {
    portalCount: '入口',
    localeCount: '语种',
    onlineNowLabel: '在线观测',
    snapshot: '实景首页预览',
    specimen: '档案标本',
    siteImprint: 'RINSHIU · 天球书目',
    siteName: '开放学术文献图谱',
    siteSubtitle: '原典数字版、辞书、开放图书与数字馆藏路标',
    siteTagline: 'RINSHIU Atlas · 开放学术文献图谱',
    siteMetaDescription: '面向多语学术读者的开放文献路标，收录原典数字版、辞书与书信库、开放图书与出版社、数字馆藏、百科与论文检索入口。',
    navCatalog: '目录',
    navSubmit: '推荐与报错',
    navAbout: '关于',
    navMainSite: 'RINSHIU 主站',
    navMainSiteLabel: '返回 rinshiu.com 主站',
    skyLabel: '切换天色',
    skyAuto: '自动',
    skyDawn: '黎明',
    skyDaylight: '晴空',
    skyTwilight: '薄暮',
    skyMidnight: '子夜',
    languageSwitchLabel: '切换界面语言',
    skipToContent: '跳至正文',
    totalItemsLabel: '收录项目',
    allItemsLabel: '全部项目',
    matchedItemsLabel: '匹配项目',
    communitySectionLabel: '社区渠道',
    searchLabel: '检索目录',
    searchPlaceholder: '检索项目、人物、标准版缩写或关键词',
    searchPlaceholderMobile: '项目、人物或缩写',
    searchInTopicPlaceholder: '在当前主题项目中检索',
    searchClear: '清除检索',
    filterButton: '筛选',
    filterClearAll: '清除全部',
    filterClearFilters: '重置筛选',
    filterApplyCount: '查看 {n} 个项目',
    filterClose: '关闭',
    facetKind: '资源形态',
    facetCapability: '用途功能',
    facetLanguage: '文献语种',
    facetAccess: '访问条件',
    facetSubject: '主题与人物',
    facetSubjectSearchPlaceholder: '过滤主题……',
    sortLabel: '排序方式',
    sortCatalogNo: '编目号',
    sortAlpha: '名称 A–Z',
    sortRelevance: '相关性',
    viewLedger: '清单',
    viewCards: '卡片',
    groupLabel: '分组方式',
    groupKind: '按形态分组',
    groupSubject: '按主题分组',
    groupLanguage: '按语种分组',
    expandAll: '全部展开',
    collapseAll: '全部收起',
    shelfMore: '展开更多（剩余 {n} 项）',
    resultsMore: '显示更多（剩余 {n} 项）',
    shelfBuddhistIndicIslamic: '佛教、印度、伊斯兰与犹太思想',
    shelfSciencePhilology: '科学史与文献学',
    shelfHumanities: '哲学与人文综合',
    shelfGerman: '德语文献',
    shelfEnglish: '英语文献',
    shelfFrench: '法语文献',
    shelfClassical: '拉丁语与古希腊语',
    shelfEastAsian: '中文与日语',
    shelfIndicSemitic: '梵语、巴利语、藏语、阿拉伯语与希伯来语',
    shelfEuropean: '其他欧洲语种与多语种',
    colNo: '编号',
    colTitle: '项目 / 译名',
    colPurpose: '用途与标签',
    colAccess: '访问条件',
    colActions: '入口',
    visitLink: '访问',
    viewDetails: '查看详情',
    indexOnlyHint: '不提供全文',
    matchReasonAbbrev: '标准版缩写',
    matchReasonAlias: '别名',
    fallbackTextNotice: '此段文字为 {lang}',
    emptyTooNarrowTitle: '当前筛选条件下没有匹配项目',
    emptyTooNarrowHint: '可以清除部分筛选条件重新查看目录。',
    emptyNoMatchTitle: '暂未收录相关项目',
    emptyNoMatchHint: '如果你知道可靠的开放学术数据库，欢迎提交推荐。',
    emptyRecommendAction: '推荐收录',
    breadcrumbCatalog: '目录',
    breadcrumbTopics: '主题',
    detailPrimaryEntry: '主要入口',
    detailPrimaryEntries: '主要入口',
    detailOtherEntries: '其他入口',
    detailUsageNotes: '使用与版本说明',
    detailMetadata: '书目资料',
    detailAbbreviations: '标准版缩写',
    detailAliases: '其他名称',
    detailRelatedReading: '相关阅读',
    detailRelatedItems: '相关项目',
    detailCopyLink: '复制本页链接',
    detailCopied: '已复制链接',
    detailReportLink: '报告失效链接或纠错',
    detailReportThisLink: '报告此链接',
    detailOpenLink: '打开入口',
    topicEditorialNoteTitle: '辨版与检索提示',
    topicBackToAll: '返回全部目录',
    topicItemsCountUnit: '项',
    submitPageTitle: '推荐学术资源与问题报告',
    submitPageLead: '无需账号，只需用你熟悉的语言填写核心信息；也欢迎直接在 GitHub 仓库提交 Issue 或 Pull Request 共同维护。',
    submitTabNew: '推荐新项目',
    submitTabReport: '报告死链或纠错',
    submitFieldTitle: '项目原名',
    submitFieldUrl: '入口网址',
    submitFieldSummaryLang: '简介语言',
    submitFieldSummary: '一句话用途',
    submitFieldAccess: '访问条件',
    submitFieldNote: '补充说明或版本提示',
    submitFieldItem: '关联条目编号',
    submitFieldReason: '问题类型',
    submitReasonBroken: '链接失效或已迁站',
    submitReasonLogin: '新增登录或收费限制',
    submitReasonChanged: '收录范围或名称变化',
    submitReasonOther: '其他信息纠错',
    submitRequired: '必填',
    submitOptional: '选填',
    submitPublicNoticeBefore: '提交内容将作为',
    submitPublicNoticeBold: '公开的 GitHub Issue（请勿填写个人信息）',
    submitPublicNoticeAfter: '进入待审队列，提交后可在 GitHub 查看处理进度。',
    submitButtonNew: '提交推荐',
    submitButtonReport: '提交报告',
    submitSubmitting: '正在提交……',
    submitSuccessTitle: '已提交至审核队列',
    submitSuccessIssueLink: '查看待审记录 #{n}',
    submitGithubFallbackTitle: '当前环境尚未启用站内直投接口，请直接通过 GitHub 模板提交：',
    submitGithubFallbackAction: '前往 GitHub 提交 Issue',
    aboutPageTitle: '关于 RINSHIU Atlas',
    aboutSelection: '收录原则',
    aboutCriteria: '优先收录由学术机构、图书馆和出版社维护，有稳定入口、可辨识版本或明确检索范围的资源。引用时请核对原站的版次与页码。',
    aboutAccess: '部分开放的项目可能只提供部分卷册。需免费注册的项目要先登录，仅索引的项目提供书目线索。具体权限以各入口为准。',
    aboutLanguages: '五语与原名',
    aboutFallback: '原名保留著录语言。若缺少当前语言的说明，依次查找英文、中文和其他可用译文，方括号标出实际语种。',
    aboutDownload: '可下载完整目录，或读取适合文本工具的精简清单。',
    aboutRights: '代码采用 MIT 许可。目录数据可在署名并注明改动后复用。原站文献另有各自的版权条款。',
    aboutSite: '主站刊登长文，Atlas 提供对应的文献入口。目录检索在浏览器中完成，主题偏好仅保存在本机。',
    submitError: '提交未成功，请重试。',
    aboutLead: '一份面向多语学术读者的开放文献路标目录。',
    aboutOpenExportsTitle: '开放数据与 AI 复用',
    aboutLicenseTitle: '开源与数据许可',
    aboutPrivacyTitle: '隐私与主站关系',
    footerExports: '开放导出',
    footerGithub: 'GitHub 共维',
    footerLicense: '代码 MIT · 目录数据 CC BY 4.0',
    notFoundTitle: '未找到对应著录',
    notFoundHint: '该页面可能已移动或尚未收录，你可以返回目录重新检索。',
    notFoundBack: '返回目录首页',
  },
  en: {
    portalCount: 'Links',
    localeCount: 'Languages',
    onlineNowLabel: 'online now',
    snapshot: 'Homepage preview',
    specimen: 'Archival plate',
    siteImprint: 'RINSHIU · Celestial Bibliography',
    siteName: 'Open Academic Literature Atlas',
    siteSubtitle: 'Digital editions, lexica, open-access books & digital archives',
    siteTagline: 'RINSHIU Atlas · Open Academic Literature Directory',
    siteMetaDescription: 'Multilingual signpost directory of open scholarly digital editions, lexica, open-access publishers, national digital archives, encyclopedias, and research repositories.',
    navCatalog: 'Catalog',
    navSubmit: 'Submit / Report',
    navAbout: 'About',
    navMainSite: 'RINSHIU Observatory',
    navMainSiteLabel: 'Visit rinshiu.com main site',
    skyLabel: 'Choose sky phase',
    skyAuto: 'Auto',
    skyDawn: 'Dawn',
    skyDaylight: 'Daylight',
    skyTwilight: 'Twilight',
    skyMidnight: 'Midnight',
    languageSwitchLabel: 'Switch interface language',
    skipToContent: 'Skip to content',
    totalItemsLabel: 'Indexed',
    allItemsLabel: 'All entries',
    matchedItemsLabel: 'Matched',
    communitySectionLabel: 'Community Channels',
    searchLabel: 'Search catalog',
    searchPlaceholder: 'Search projects, authors, abbreviations or keywords',
    searchPlaceholderMobile: 'Projects, authors or sigils',
    searchInTopicPlaceholder: 'Search within this topic',
    searchClear: 'Clear search',
    filterButton: 'Filter',
    filterClearAll: 'Clear all',
    filterClearFilters: 'Reset filters',
    filterApplyCount: 'Show {n} entries',
    filterClose: 'Close',
    facetKind: 'Resource Type',
    facetCapability: 'Capabilities',
    facetLanguage: 'Source Language',
    facetAccess: 'Access',
    facetSubject: 'Topics & Authors',
    facetSubjectSearchPlaceholder: 'Filter topics…',
    sortLabel: 'Sort by',
    sortCatalogNo: 'Catalog No.',
    sortAlpha: 'Title A–Z',
    sortRelevance: 'Relevance',
    viewLedger: 'Ledger',
    viewCards: 'Cards',
    groupLabel: 'Group by',
    groupKind: 'Resource type',
    groupSubject: 'Subject',
    groupLanguage: 'Language',
    expandAll: 'Expand all',
    collapseAll: 'Collapse all',
    shelfMore: 'Show more ({n} left)',
    resultsMore: 'Show more results ({n} left)',
    shelfBuddhistIndicIslamic: 'Buddhist, Indic, Islamic & Jewish Thought',
    shelfSciencePhilology: 'History of Science & Philology',
    shelfHumanities: 'General Philosophy & Humanities',
    shelfGerman: 'German',
    shelfEnglish: 'English',
    shelfFrench: 'French',
    shelfClassical: 'Latin & Ancient Greek',
    shelfEastAsian: 'Chinese & Japanese',
    shelfIndicSemitic: 'Sanskrit, Pali, Tibetan, Arabic & Hebrew',
    shelfEuropean: 'Other European Languages & Multilingual Works',
    colNo: 'No.',
    colTitle: 'Project / Title',
    colPurpose: 'Purpose & Tags',
    colAccess: 'Access',
    colActions: 'Entry',
    visitLink: 'Visit',
    viewDetails: 'Details',
    indexOnlyHint: 'No full text',
    matchReasonAbbrev: 'Standard sigil',
    matchReasonAlias: 'Alias',
    fallbackTextNotice: 'Text shown in {lang}',
    emptyTooNarrowTitle: 'No entries match the active filters',
    emptyTooNarrowHint: 'Clear one or more filters to broaden the catalog view.',
    emptyNoMatchTitle: 'Not indexed yet',
    emptyNoMatchHint: 'Know a reliable open scholarly database? Recommend it for inclusion.',
    emptyRecommendAction: 'Recommend resource',
    breadcrumbCatalog: 'Catalog',
    breadcrumbTopics: 'Topics',
    detailPrimaryEntry: 'Primary Entry',
    detailPrimaryEntries: 'Primary Entries',
    detailOtherEntries: 'Additional Entries',
    detailUsageNotes: 'Edition & Usage Notes',
    detailMetadata: 'Bibliographic Record',
    detailAbbreviations: 'Standard Sigils',
    detailAliases: 'Also Known As',
    detailRelatedReading: 'Related Reading',
    detailRelatedItems: 'Related Entries',
    detailCopyLink: 'Copy record URL',
    detailCopied: 'Link copied',
    detailReportLink: 'Report broken link or correction',
    detailReportThisLink: 'Report link',
    detailOpenLink: 'Open entry',
    topicEditorialNoteTitle: 'Edition & Search Note',
    topicBackToAll: 'Back to full catalog',
    topicItemsCountUnit: 'entries',
    submitPageTitle: 'Recommend a Resource or Report an Issue',
    submitPageLead: 'No account required—write in any language you prefer. Co-maintainers may also open Issues or Pull Requests directly on GitHub.',
    submitTabNew: 'Recommend Resource',
    submitTabReport: 'Report Broken Link',
    submitFieldTitle: 'Original Project Name',
    submitFieldUrl: 'Entry URL',
    submitFieldSummaryLang: 'Description Language',
    submitFieldSummary: 'One-line Purpose',
    submitFieldAccess: 'Access Condition',
    submitFieldNote: 'Additional Notes or Caveats',
    submitFieldItem: 'Entry ID',
    submitFieldReason: 'Issue Type',
    submitReasonBroken: 'Broken or moved URL',
    submitReasonLogin: 'New paywall or login barrier',
    submitReasonChanged: 'Scope or title changed',
    submitReasonOther: 'Other correction',
    submitRequired: 'Required',
    submitOptional: 'Optional',
    submitPublicNoticeBefore: 'Submissions are posted as a ',
    submitPublicNoticeBold: 'public GitHub Issue (do not include personal data)',
    submitPublicNoticeAfter: ' in the review queue so progress remains transparent.',
    submitButtonNew: 'Submit Recommendation',
    submitButtonReport: 'Submit Report',
    submitSubmitting: 'Submitting…',
    submitSuccessTitle: 'Submitted to review queue',
    submitSuccessIssueLink: 'View issue #{n}',
    submitGithubFallbackTitle: 'Direct web submission is not enabled in this environment. Submit via GitHub instead:',
    submitGithubFallbackAction: 'Open GitHub Issue',
    aboutPageTitle: 'About RINSHIU Atlas',
    aboutSelection: 'Selection criteria',
    aboutCriteria: 'We favor stable resources maintained by scholars, libraries and publishers that identify editions or describe their coverage. Check the source for pagination and edition details before citing.',
    aboutAccess: 'Partial access may cover selected volumes only. Free registration requires a login. Indexes provide references only. Check each link for specific limits.',
    aboutLanguages: 'Five languages and original titles',
    aboutFallback: 'Titles retain their original language. Missing descriptions fall back to English, then Chinese, then another available language. Brackets identify the language shown.',
    aboutDownload: 'Download the full catalog or a compact list for text processing.',
    aboutRights: 'The code uses the MIT license. Credit the catalog and indicate changes when reusing its data. Linked works retain their own terms.',
    aboutSite: 'The main site publishes essays. Atlas links to their sources. Searches run in your browser and theme preferences stay on your device.',
    submitError: 'Submission failed. Please try again.',
    aboutLead: 'A multilingual signpost catalog of open scholarly literature and digital editions.',
    aboutOpenExportsTitle: 'Open Data & AI Reuse',
    aboutLicenseTitle: 'Code & Data Licenses',
    aboutPrivacyTitle: 'Privacy & Relationship to RINSHIU',
    footerExports: 'Open Exports',
    footerGithub: 'GitHub Repository',
    footerLicense: 'Code MIT · Catalog Data CC BY 4.0',
    notFoundTitle: 'Record Not Found',
    notFoundHint: 'This entry may have moved or has not been indexed yet.',
    notFoundBack: 'Return to Catalog',
  },
  de: {
    portalCount: 'Zugänge',
    localeCount: 'Sprachen',
    onlineNowLabel: 'gerade online',
    snapshot: 'Startseitenvorschau',
    specimen: 'Archivtafel',
    siteImprint: 'RINSHIU · Himmelsbibliographie',
    siteName: 'Atlas offener Forschungsliteratur',
    siteSubtitle: 'Digitale Editionen, Wörterbücher, Open-Access-Bücher & digitale Sammlungen',
    siteTagline: 'RINSHIU Atlas · Verzeichnis offener Forschungsliteratur',
    siteMetaDescription: 'Mehrsprachiges Wegweiser-Verzeichnis für offene digitale Editionen, Wörterbücher, Open-Access-Verlage, digitale Bibliotheken und Forschungsrepositorien.',
    navCatalog: 'Katalog',
    navSubmit: 'Melden & vorschlagen',
    navAbout: 'Über',
    navMainSite: 'RINSHIU Hauptseite',
    navMainSiteLabel: 'Zur Hauptseite rinshiu.com',
    skyLabel: 'Himmelsphase wählen',
    skyAuto: 'Automatisch',
    skyDawn: 'Morgenrot',
    skyDaylight: 'Tageslicht',
    skyTwilight: 'Abendrot',
    skyMidnight: 'Mitternacht',
    languageSwitchLabel: 'Oberflächensprache wechseln',
    skipToContent: 'Zum Inhalt springen',
    totalItemsLabel: 'Einträge',
    allItemsLabel: 'Alle Einträge',
    matchedItemsLabel: 'Treffer',
    communitySectionLabel: 'Community-Kanäle',
    searchLabel: 'Katalog durchsuchen',
    searchPlaceholder: 'Projekte, Namen, Siglen oder Stichwörter suchen',
    searchPlaceholderMobile: 'Projekte, Namen, Siglen',
    searchInTopicPlaceholder: 'In diesem Thema suchen',
    searchClear: 'Suche leeren',
    filterButton: 'Filter',
    filterClearAll: 'Alle löschen',
    filterClearFilters: 'Filter zurücksetzen',
    filterApplyCount: '{n} Einträge anzeigen',
    filterClose: 'Schließen',
    facetKind: 'Ressourcentyp',
    facetCapability: 'Funktionen',
    facetLanguage: 'Quellsprache',
    facetAccess: 'Zugang',
    facetSubject: 'Themen & Personen',
    facetSubjectSearchPlaceholder: 'Themen filtern…',
    sortLabel: 'Sortierung',
    sortCatalogNo: 'Katalog-Nr.',
    sortAlpha: 'Name A–Z',
    sortRelevance: 'Relevanz',
    viewLedger: 'Liste',
    viewCards: 'Karten',
    groupLabel: 'Gruppieren nach',
    groupKind: 'Ressourcentyp',
    groupSubject: 'Thema',
    groupLanguage: 'Sprache',
    expandAll: 'Alle öffnen',
    collapseAll: 'Alle schließen',
    shelfMore: 'Mehr anzeigen ({n} übrig)',
    resultsMore: 'Weitere Treffer anzeigen ({n} übrig)',
    shelfBuddhistIndicIslamic: 'Buddhismus, Indologie, Islam & Judentum',
    shelfSciencePhilology: 'Wissenschaftsgeschichte & Philologie',
    shelfHumanities: 'Philosophie & Geisteswissenschaften',
    shelfGerman: 'Deutsch',
    shelfEnglish: 'Englisch',
    shelfFrench: 'Französisch',
    shelfClassical: 'Latein & Altgriechisch',
    shelfEastAsian: 'Chinesisch & Japanisch',
    shelfIndicSemitic: 'Sanskrit, Pali, Tibetisch, Arabisch & Hebräisch',
    shelfEuropean: 'Weitere europäische Sprachen & mehrsprachige Werke',
    colNo: 'Nr.',
    colTitle: 'Projekt / Titel',
    colPurpose: 'Zweck & Schlagwörter',
    colAccess: 'Zugang',
    colActions: 'Einstieg',
    visitLink: 'Öffnen',
    viewDetails: 'Details',
    indexOnlyHint: 'Kein Volltext',
    matchReasonAbbrev: 'Editions-Sigle',
    matchReasonAlias: 'Alias',
    fallbackTextNotice: 'Text auf {lang}',
    emptyTooNarrowTitle: 'Keine Einträge für diese Filterkombination',
    emptyTooNarrowHint: 'Heben Sie einzelne Filter auf, um den Katalog zu erweitern.',
    emptyNoMatchTitle: 'Noch nicht verzeichnet',
    emptyNoMatchHint: 'Kennen Sie eine verlässliche offene Forschungsdatenbank? Schlagen Sie sie vor.',
    emptyRecommendAction: 'Ressource vorschlagen',
    breadcrumbCatalog: 'Katalog',
    breadcrumbTopics: 'Themen',
    detailPrimaryEntry: 'Hauptzugang',
    detailPrimaryEntries: 'Hauptzugänge',
    detailOtherEntries: 'Weitere Zugänge',
    detailUsageNotes: 'Editions- & Nutzungshinweise',
    detailMetadata: 'Bibliografische Angaben',
    detailAbbreviations: 'Siglen',
    detailAliases: 'Weitere Bezeichnungen',
    detailRelatedReading: 'Weiterführende Beiträge',
    detailRelatedItems: 'Verwandte Einträge',
    detailCopyLink: 'Eintragslink kopieren',
    detailCopied: 'Link kopiert',
    detailReportLink: 'Defekten Link oder Korrektur melden',
    detailReportThisLink: 'Link melden',
    detailOpenLink: 'Zugang öffnen',
    topicEditorialNoteTitle: 'Editions- & Suchhinweis',
    topicBackToAll: 'Zum Gesamtkatalog',
    topicItemsCountUnit: 'Einträge',
    submitPageTitle: 'Ressource vorschlagen oder Fehler melden',
    submitPageLead: 'Ohne Anmeldung und in jeder unterstützten Sprache. Beiträge per GitHub-Issue oder Pull Request sind ebenfalls willkommen.',
    submitTabNew: 'Neues Projekt vorschlagen',
    submitTabReport: 'Defekten Link melden',
    submitFieldTitle: 'Originalname des Projekts',
    submitFieldUrl: 'URL des Zugangs',
    submitFieldSummaryLang: 'Sprache der Beschreibung',
    submitFieldSummary: 'Zweck in einem Satz',
    submitFieldAccess: 'Zugangsbedingung',
    submitFieldNote: 'Zusätzliche Hinweise',
    submitFieldItem: 'Eintrags-ID',
    submitFieldReason: 'Art des Problems',
    submitReasonBroken: 'Link defekt oder umgezogen',
    submitReasonLogin: 'Neue Anmeldung oder Bezahlschranke',
    submitReasonChanged: 'Umfang oder Name geändert',
    submitReasonOther: 'Sonstige Korrektur',
    submitRequired: 'Pflichtfeld',
    submitOptional: 'Optional',
    submitPublicNoticeBefore: 'Einsendungen werden als ',
    submitPublicNoticeBold: 'öffentliches GitHub-Issue (keine personenbezogenen Daten angeben)',
    submitPublicNoticeAfter: ' zur Prüfung eingestellt.',
    submitButtonNew: 'Vorschlag senden',
    submitButtonReport: 'Meldung senden',
    submitSubmitting: 'Wird gesendet…',
    submitSuccessTitle: 'Zur Prüfung eingereicht',
    submitSuccessIssueLink: 'Issue #{n} ansehen',
    submitGithubFallbackTitle: 'Das Webformular ist hier noch nicht konfiguriert. Bitte direkt über GitHub melden:',
    submitGithubFallbackAction: 'GitHub-Issue öffnen',
    aboutPageTitle: 'Über RINSHIU Atlas',
    aboutSelection: 'Auswahlkriterien',
    aboutCriteria: 'Wir bevorzugen beständige Angebote aus Forschung, Bibliotheken und Verlagen mit klaren Angaben zur Ausgabe oder zum Bestand. Prüfen Sie vor dem Zitieren Ausgabe und Seitenzahl am Original.',
    aboutAccess: 'Bei Teilzugang sind etwa einzelne Bände frei. Eine kostenlose Registrierung erfordert eine Anmeldung. Indizes liefern nur Nachweise. Beachten Sie die Hinweise zum jeweiligen Link.',
    aboutLanguages: 'Fünf Sprachen und Originaltitel',
    aboutFallback: 'Originaltitel bleiben erhalten. Fehlt eine Beschreibung, erscheint sie zuerst auf Englisch, dann auf Chinesisch oder in einer weiteren verfügbaren Sprache. Die Sprache steht in eckigen Klammern.',
    aboutDownload: 'Der vollständige Katalog und eine Kurzliste zur Textverarbeitung stehen zum Download bereit.',
    aboutRights: 'Der Code steht unter der MIT-Lizenz. Bei der Datennutzung sind Quelle und Änderungen anzugeben. Für verlinkte Werke gelten eigene Bedingungen.',
    aboutSite: 'Die Hauptseite veröffentlicht Essays, Atlas erschließt die Quellen. Die Suche läuft im Browser. Die Farbauswahl bleibt auf dem Gerät.',
    submitError: 'Senden fehlgeschlagen. Bitte erneut versuchen.',
    aboutLead: 'Ein mehrsprachiger Wegweiser zu offenen akademischen Texteditionen und Sammlungen.',
    aboutOpenExportsTitle: 'Offene Daten & KI-Nutzung',
    aboutLicenseTitle: 'Code- & Datenlizenzen',
    aboutPrivacyTitle: 'Datenschutz & Bezug zu RINSHIU',
    footerExports: 'Offene Exporte',
    footerGithub: 'GitHub-Repository',
    footerLicense: 'Code MIT · Katalogdaten CC BY 4.0',
    notFoundTitle: 'Eintrag nicht gefunden',
    notFoundHint: 'Diese Seite wurde möglicherweise verschoben oder noch nicht aufgenommen.',
    notFoundBack: 'Zurück zum Katalog',
  },
  fr: {
    portalCount: 'Accès',
    localeCount: 'Langues',
    onlineNowLabel: 'en ligne',
    snapshot: 'Aperçu de l’accueil',
    specimen: 'Planche d’archives',
    siteImprint: 'RINSHIU · Bibliographie céleste',
    siteName: 'Atlas des ressources académiques ouvertes',
    siteSubtitle: 'Éditions numériques, dictionnaires, livres en accès libre & archives',
    siteTagline: 'RINSHIU Atlas · Répertoire des ressources académiques ouvertes',
    siteMetaDescription: 'Répertoire multilingue d’éditions numériques critiques, dictionnaires, éditeurs en libre accès, bibliothèques numériques et archives de recherche.',
    navCatalog: 'Catalogue',
    navSubmit: 'Proposer / Signaler',
    navAbout: 'À propos',
    navMainSite: 'Site RINSHIU',
    navMainSiteLabel: 'Aller sur le site principal rinshiu.com',
    skyLabel: 'Choisir la phase du ciel',
    skyAuto: 'Automatique',
    skyDawn: 'Aube',
    skyDaylight: 'Jour',
    skyTwilight: 'Crépuscule',
    skyMidnight: 'Minuit',
    languageSwitchLabel: 'Changer la langue de l’interface',
    skipToContent: 'Aller au contenu',
    totalItemsLabel: 'Notices',
    allItemsLabel: 'Toutes les notices',
    matchedItemsLabel: 'Résultats',
    communitySectionLabel: 'Canaux communautaires',
    searchLabel: 'Rechercher dans le catalogue',
    searchPlaceholder: 'Rechercher un projet, un nom, un sigle ou un mot-clé',
    searchPlaceholderMobile: 'Projet, nom ou sigle',
    searchInTopicPlaceholder: 'Rechercher dans ce thème',
    searchClear: 'Effacer la recherche',
    filterButton: 'Filtres',
    filterClearAll: 'Tout effacer',
    filterClearFilters: 'Réinitialiser les filtres',
    filterApplyCount: 'Afficher {n} notices',
    filterClose: 'Fermer',
    facetKind: 'Type de ressource',
    facetCapability: 'Usages',
    facetLanguage: 'Langue des textes',
    facetAccess: 'Accès',
    facetSubject: 'Thèmes & auteurs',
    facetSubjectSearchPlaceholder: 'Filtrer les thèmes…',
    sortLabel: 'Trier par',
    sortCatalogNo: 'N° de catalogue',
    sortAlpha: 'Titre A–Z',
    sortRelevance: 'Pertinence',
    viewLedger: 'Liste',
    viewCards: 'Fiches',
    groupLabel: 'Grouper par',
    groupKind: 'Type',
    groupSubject: 'Thème',
    groupLanguage: 'Langue',
    expandAll: 'Tout déplier',
    collapseAll: 'Tout replier',
    shelfMore: 'Afficher plus ({n} restantes)',
    resultsMore: 'Afficher plus de résultats ({n} restants)',
    shelfBuddhistIndicIslamic: 'Pensées bouddhique, indienne, islamique et juive',
    shelfSciencePhilology: 'Histoire des sciences et philologie',
    shelfHumanities: 'Philosophie et sciences humaines',
    shelfGerman: 'Allemand',
    shelfEnglish: 'Anglais',
    shelfFrench: 'Français',
    shelfClassical: 'Latin et grec ancien',
    shelfEastAsian: 'Chinois et japonais',
    shelfIndicSemitic: 'Sanskrit, pali, tibétain, arabe et hébreu',
    shelfEuropean: 'Autres langues européennes et œuvres multilingues',
    colNo: 'N°',
    colTitle: 'Projet / Titre',
    colPurpose: 'Usage & étiquettes',
    colAccess: 'Accès',
    colActions: 'Entrée',
    visitLink: 'Ouvrir',
    viewDetails: 'Notice',
    indexOnlyHint: 'Sans texte intégral',
    matchReasonAbbrev: 'Sigle usuel',
    matchReasonAlias: 'Variante',
    fallbackTextNotice: 'Texte affiché en {lang}',
    emptyTooNarrowTitle: 'Aucune notice ne correspond à ces filtres',
    emptyTooNarrowHint: 'Retirez un ou plusieurs filtres pour élargir la recherche.',
    emptyNoMatchTitle: 'Pas encore référencé',
    emptyNoMatchHint: 'Vous connaissez une ressource académique ouverte fiable ? Proposez-la.',
    emptyRecommendAction: 'Proposer une ressource',
    breadcrumbCatalog: 'Catalogue',
    breadcrumbTopics: 'Thèmes',
    detailPrimaryEntry: 'Accès principal',
    detailPrimaryEntries: 'Accès principaux',
    detailOtherEntries: 'Autres accès',
    detailUsageNotes: 'Notes d’édition et d’usage',
    detailMetadata: 'Notice bibliographique',
    detailAbbreviations: 'Sigles',
    detailAliases: 'Autres noms',
    detailRelatedReading: 'Lectures associées',
    detailRelatedItems: 'Notices associées',
    detailCopyLink: 'Copier le lien de la notice',
    detailCopied: 'Lien copié',
    detailReportLink: 'Signaler un lien mort ou une erreur',
    detailReportThisLink: 'Signaler ce lien',
    detailOpenLink: 'Ouvrir l’accès',
    topicEditorialNoteTitle: 'Note d’édition et de recherche',
    topicBackToAll: 'Retour au catalogue complet',
    topicItemsCountUnit: 'notices',
    submitPageTitle: 'Proposer une ressource ou signaler un lien',
    submitPageLead: 'Sans compte et dans la langue de votre choix. Les contributions directes via GitHub (Issue ou PR) sont également bienvenues.',
    submitTabNew: 'Proposer un projet',
    submitTabReport: 'Signaler un problème',
    submitFieldTitle: 'Nom original du projet',
    submitFieldUrl: 'URL d’accès',
    submitFieldSummaryLang: 'Langue de la description',
    submitFieldSummary: 'Usage en une phrase',
    submitFieldAccess: 'Condition d’accès',
    submitFieldNote: 'Précisions ou remarques',
    submitFieldItem: 'Identifiant de notice',
    submitFieldReason: 'Type de problème',
    submitReasonBroken: 'Lien cassé ou déplacé',
    submitReasonLogin: 'Nouvelle barrière ou inscription',
    submitReasonChanged: 'Contenu ou nom modifié',
    submitReasonOther: 'Autre correction',
    submitRequired: 'Obligatoire',
    submitOptional: 'Facultatif',
    submitPublicNoticeBefore: 'Votre envoi crée une ',
    submitPublicNoticeBold: 'Issue GitHub publique (n’indiquez aucune donnée personnelle)',
    submitPublicNoticeAfter: ' dans la file de vérification.',
    submitButtonNew: 'Envoyer la proposition',
    submitButtonReport: 'Envoyer le signalement',
    submitSubmitting: 'Envoi en cours…',
    submitSuccessTitle: 'Transmis pour vérification',
    submitSuccessIssueLink: 'Voir l’Issue #{n}',
    submitGithubFallbackTitle: 'Le formulaire direct n’est pas activé ici. Passez par GitHub :',
    submitGithubFallbackAction: 'Ouvrir une Issue GitHub',
    aboutPageTitle: 'À propos de RINSHIU Atlas',
    aboutSelection: 'Critères de sélection',
    aboutCriteria: 'Nous privilégions les ressources stables des institutions scientifiques, bibliothèques et éditeurs qui précisent leur couverture ou leur édition. Avant de citer, vérifiez la pagination et l’édition à la source.',
    aboutAccess: 'L’accès partiel peut se limiter à certains volumes. Une inscription gratuite implique une connexion. Les index donnent uniquement des références. Consultez les conditions de chaque lien.',
    aboutLanguages: 'Cinq langues et titres originaux',
    aboutFallback: 'Les titres gardent leur langue d’origine. Si la notice manque, elle apparaît en anglais, à défaut en chinois, puis dans une autre langue disponible. La langue figure entre crochets.',
    aboutDownload: 'Téléchargez le catalogue complet ou une liste abrégée pour le traitement de texte.',
    aboutRights: 'Le code est sous licence MIT. Pour réutiliser les données, citez la source et signalez les modifications. Les œuvres liées ont leurs propres conditions.',
    aboutSite: 'Le site principal publie des essais. Atlas donne accès aux sources. La recherche se fait dans le navigateur et le thème reste enregistré sur votre appareil.',
    submitError: 'Échec de l’envoi. Veuillez réessayer.',
    aboutLead: 'Un répertoire multilingue de ressources et d’éditions académiques ouvertes.',
    aboutOpenExportsTitle: 'Données ouvertes & agents IA',
    aboutLicenseTitle: 'Licences du code et des données',
    aboutPrivacyTitle: 'Confidentialité & lien avec RINSHIU',
    footerExports: 'Exports ouverts',
    footerGithub: 'Dépôt GitHub',
    footerLicense: 'Code MIT · Données CC BY 4.0',
    notFoundTitle: 'Notice introuvable',
    notFoundHint: 'Cette page a peut-être été déplacée ou n’est pas encore cataloguée.',
    notFoundBack: 'Retour au catalogue',
  },
  ja: {
    portalCount: '入口',
    localeCount: '言語',
    onlineNowLabel: 'オンライン閲覧中',
    snapshot: 'トップページのプレビュー',
    specimen: '資料図版',
    siteImprint: 'RINSHIU · 天球書目',
    siteName: 'オープン学術文献図譜',
    siteSubtitle: '原典デジタル版・辞典・オープンアクセス書籍・デジタル館蔵の道標',
    siteTagline: 'RINSHIU Atlas · オープン学術文献図譜',
    siteMetaDescription: '原典デジタル版、辞典・書簡データベース、オープンアクセス出版社、国立デジタル館蔵、百科・論文リポジトリを束ねる多言語学術文献ディレクトリ。',
    navCatalog: '目録',
    navSubmit: '推薦・報告',
    navAbout: '概要',
    navMainSite: 'RINSHIU 本館',
    navMainSiteLabel: 'rinshiu.com 本館へ移動',
    skyLabel: '空の色を切り替える',
    skyAuto: '自動',
    skyDawn: '黎明',
    skyDaylight: '晴天',
    skyTwilight: '薄暮',
    skyMidnight: '子夜',
    languageSwitchLabel: '表示言語を切替',
    skipToContent: '本文へ移動',
    totalItemsLabel: '収録項目',
    allItemsLabel: '全項目',
    matchedItemsLabel: '該当項目',
    communitySectionLabel: 'コミュニティ経路',
    searchLabel: '目録を検索',
    searchPlaceholder: 'プロジェクト・人名・標準版略号・キーワードを検索',
    searchPlaceholderMobile: '名称・人名・略号',
    searchInTopicPlaceholder: 'この主題内で検索',
    searchClear: '検索をクリア',
    filterButton: '絞り込み',
    filterClearAll: 'すべて解除',
    filterClearFilters: '条件をリセット',
    filterApplyCount: '{n} 件を表示',
    filterClose: '閉じる',
    facetKind: '資料形態',
    facetCapability: '機能・用途',
    facetLanguage: '収録言語',
    facetAccess: '公開条件',
    facetSubject: '主題・人名',
    facetSubjectSearchPlaceholder: '主題を絞り込む…',
    sortLabel: '並び順',
    sortCatalogNo: '目録番号',
    sortAlpha: '名称 A–Z',
    sortRelevance: '関連度',
    viewLedger: '一覧',
    viewCards: 'カード',
    groupLabel: '分類方法',
    groupKind: '形態別',
    groupSubject: 'テーマ別',
    groupLanguage: '言語別',
    expandAll: 'すべて開く',
    collapseAll: 'すべて閉じる',
    shelfMore: 'さらに表示（残り {n} 件）',
    resultsMore: '検索結果をさらに表示（残り {n} 件）',
    shelfBuddhistIndicIslamic: '仏教・インド・イスラーム・ユダヤ思想',
    shelfSciencePhilology: '科学史・文献学',
    shelfHumanities: '哲学・人文学全般',
    shelfGerman: 'ドイツ語文献',
    shelfEnglish: '英語文献',
    shelfFrench: 'フランス語文献',
    shelfClassical: 'ラテン語・古典ギリシア語',
    shelfEastAsian: '中国語・日本語',
    shelfIndicSemitic: 'サンスクリット語・パーリ語・チベット語・アラビア語・ヘブライ語',
    shelfEuropean: 'その他のヨーロッパ諸語・多言語文献',
    colNo: '番号',
    colTitle: '名称 / 訳名',
    colPurpose: '用途・タグ',
    colAccess: '公開条件',
    colActions: '入口',
    visitLink: '開く',
    viewDetails: '詳細',
    indexOnlyHint: '本文なし',
    matchReasonAbbrev: '標準版略号',
    matchReasonAlias: '別名',
    fallbackTextNotice: '{lang}で表示中',
    emptyTooNarrowTitle: '条件に一致する項目がありません',
    emptyTooNarrowHint: '絞り込み条件を一部解除してお試しください。',
    emptyNoMatchTitle: 'まだ収録されていません',
    emptyNoMatchHint: '信頼できる公開学術データベースをご存知でしたらご推薦ください。',
    emptyRecommendAction: '収録を推薦する',
    breadcrumbCatalog: '目録',
    breadcrumbTopics: '主題',
    detailPrimaryEntry: '主要入口',
    detailPrimaryEntries: '主要入口',
    detailOtherEntries: 'その他の入口',
    detailUsageNotes: '版・利用上の注意',
    detailMetadata: '書誌情報',
    detailAbbreviations: '標準版略号',
    detailAliases: '別名・表記ゆれ',
    detailRelatedReading: '関連論考',
    detailRelatedItems: '関連項目',
    detailCopyLink: 'このページのURLをコピー',
    detailCopied: 'コピーしました',
    detailReportLink: 'リンク切れ・修正を報告',
    detailReportThisLink: 'このリンクを報告',
    detailOpenLink: '入口を開く',
    topicEditorialNoteTitle: '版の選び方・検索メモ',
    topicBackToAll: '全目録へ戻る',
    topicItemsCountUnit: '件',
    submitPageTitle: '学術リソースの推薦・不具合報告',
    submitPageLead: 'アカウント不要で、書きやすい言語ひとつだけで送信できます。GitHub からの Issue / Pull Request による共同編集も歓迎します。',
    submitTabNew: '新規プロジェクトを推薦',
    submitTabReport: 'リンク切れ・訂正を報告',
    submitFieldTitle: 'プロジェクト原名',
    submitFieldUrl: '入口 URL',
    submitFieldSummaryLang: '説明の言語',
    submitFieldSummary: '一行の用途説明',
    submitFieldAccess: '公開条件',
    submitFieldNote: '補足・版に関する注意',
    submitFieldItem: '対象項目 ID',
    submitFieldReason: '報告内容',
    submitReasonBroken: 'リンク切れ・移転',
    submitReasonLogin: 'ログインや課金要件が追加された',
    submitReasonChanged: '収録範囲や名称が変更された',
    submitReasonOther: 'その他の訂正',
    submitRequired: '必須',
    submitOptional: '任意',
    submitPublicNoticeBefore: '送信内容は',
    submitPublicNoticeBold: '公開の GitHub Issue（個人情報は記入しないでください）',
    submitPublicNoticeAfter: 'として確認待ち一覧に登録されます。',
    submitButtonNew: '推薦を送信',
    submitButtonReport: '報告を送信',
    submitSubmitting: '送信中…',
    submitSuccessTitle: '確認待ち一覧へ登録しました',
    submitSuccessIssueLink: 'Issue #{n} を開く',
    submitGithubFallbackTitle: 'この環境では直接送信が無効です。GitHub からご提出ください：',
    submitGithubFallbackAction: 'GitHub Issue を開く',
    aboutPageTitle: 'RINSHIU Atlas について',
    aboutSelection: '収録方針',
    aboutCriteria: '研究機関、図書館、出版社などが継続して管理し、版や検索範囲を明示した資料を優先します。引用の際は原サイトで版とページをご確認ください。',
    aboutAccess: '一部公開では閲覧できる巻が限られる場合があります。無料登録制ではログインが必要です。索引のみの場合は書誌情報を参照できます。各リンクの条件をご確認ください。',
    aboutLanguages: '五言語と原題',
    aboutFallback: '原題は原語で記載します。説明がない場合は英語、中国語、その他の言語の順に表示し、角括弧内に言語を示します。',
    aboutDownload: '全目録とテキスト処理用の簡易一覧をダウンロードできます。',
    aboutRights: 'コードは MIT ライセンスです。目録データの再利用時には出典と変更点を明記してください。リンク先の資料には各サイトの条件が適用されます。',
    aboutSite: '本サイトでは論考を掲載し、Atlas はその資料への入口を案内します。検索はブラウザ内で行い、配色の設定は端末に保存します。',
    submitError: '送信できませんでした。もう一度お試しください。',
    aboutLead: '多言語の研究者・学生に向けたオープン学術文献の道標目録。',
    aboutOpenExportsTitle: 'オープンデータと AI 連携',
    aboutLicenseTitle: 'コードおよびデータのライセンス',
    aboutPrivacyTitle: 'プライバシーと RINSHIU 本館との関係',
    footerExports: 'データ出力',
    footerGithub: 'GitHub リポジトリ',
    footerLicense: 'コード MIT · 目録データ CC BY 4.0',
    notFoundTitle: '該当する書誌が見つかりません',
    notFoundHint: 'ページが移動したか、まだ収録されていない可能性があります。',
    notFoundBack: '目録トップへ戻る',
  },
};

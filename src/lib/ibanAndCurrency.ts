export interface IbanCountrySpec {
  code: string;
  name: string;
  length: number;
  defaultCurrency: string;
  placeholder: string;
  banks: string[];
}

export const IBAN_COUNTRIES: IbanCountrySpec[] = [
  { code: 'DE', name: 'Germany', length: 22, defaultCurrency: 'EUR', placeholder: 'DE89 3704 0044 0532 0130 00', banks: ['Sparkasse', 'Sparkasse Schwarzwald-Baar', 'Deutsche Bank', 'Commerzbank', 'Volksbank / Raiffeisenbank', 'Postbank', 'ING-DiBa', 'N26', 'DKB', 'HypoVereinsbank'] },
  { code: 'AE', name: 'United Arab Emirates', length: 23, defaultCurrency: 'AED', placeholder: 'AE07 0331 2345 6789 0123 456', banks: ['RAKBANK', 'Emirates NBD (ENBD)', 'ADCB', 'Mashreq Bank', 'First Abu Dhabi Bank (FAB)', 'Dubai Islamic Bank (DIB)', 'Emirates Islamic', 'Wio Bank'] },
  { code: 'AT', name: 'Austria', length: 20, defaultCurrency: 'EUR', placeholder: 'AT61 1904 3002 3457 3201', banks: ['Erste Bank', 'Raiffeisen Bank', 'UniCredit Bank Austria', 'BAWAG'] },
  { code: 'CH', name: 'Switzerland', length: 21, defaultCurrency: 'CHF', placeholder: 'CH93 0076 2011 6238 5295 7', banks: ['UBS', 'Raiffeisen Schweiz', 'Zürcher Kantonalbank', 'PostFinance'] },
  { code: 'GB', name: 'United Kingdom', length: 22, defaultCurrency: 'GBP', placeholder: 'GB29 NWBK 6016 1331 9268 19', banks: ['HSBC UK', 'Barclays', 'Lloyds Bank', 'NatWest', 'Monzo', 'Revolut'] },
  { code: 'FR', name: 'France', length: 27, defaultCurrency: 'EUR', placeholder: 'FR76 3000 6000 0112 3456 7890 189', banks: ['BNP Paribas', 'Crédit Agricole', 'Société Générale', 'Crédit Mutuel', 'Qonto'] },
  { code: 'SA', name: 'Saudi Arabia', length: 24, defaultCurrency: 'SAR', placeholder: 'SA03 8000 0000 6080 1016 7519', banks: ['Al Rajhi Bank', 'Saudi National Bank (SNB)', 'Riyad Bank', 'SABB'] },
  { code: 'NL', name: 'Netherlands', length: 18, defaultCurrency: 'EUR', placeholder: 'NL91 ABNA 0417 1643 00', banks: ['ING', 'Rabobank', 'ABN AMRO', 'bunq'] },
  { code: 'BE', name: 'Belgium', length: 16, defaultCurrency: 'EUR', placeholder: 'BE68 5390 0754 7034', banks: ['KBC', 'BNP Paribas Fortis', 'ING Belgium', 'Belfius'] },
  { code: 'ES', name: 'Spain', length: 24, defaultCurrency: 'EUR', placeholder: 'ES91 2100 0418 4502 0005 1332', banks: ['Santander', 'BBVA', 'CaixaBank', 'Sabadell'] },
  { code: 'IT', name: 'Italy', length: 27, defaultCurrency: 'EUR', placeholder: 'IT60 X054 2811 1010 0000 0123 456', banks: ['Intesa Sanpaolo', 'UniCredit', 'Banco BPM', 'Fineco'] },
  { code: 'LU', name: 'Luxembourg', length: 20, defaultCurrency: 'EUR', placeholder: 'LU28 0019 4006 4475 0000', banks: ['BGL BNP Paribas', 'BCEE (Spuerkeess)', 'BIL'] },
  { code: 'IE', name: 'Ireland', length: 22, defaultCurrency: 'EUR', placeholder: 'IE29 AIBK 9311 5212 3456 78', banks: ['AIB', 'Bank of Ireland', 'PTSB'] },
  { code: 'PT', name: 'Portugal', length: 25, defaultCurrency: 'EUR', placeholder: 'PT50 0002 0123 1234 5678 9015 4', banks: ['Millennium bcp', 'Caixa Geral de Depósitos', 'Novo Banco'] },
  { code: 'PL', name: 'Poland', length: 28, defaultCurrency: 'PLN', placeholder: 'PL61 1090 1014 0000 0712 1981 2874', banks: ['PKO BP', 'mBank', 'ING Bank Śląski', 'Santander Polska'] },
  { code: 'SE', name: 'Sweden', length: 24, defaultCurrency: 'SEK', placeholder: 'SE45 5000 0000 0583 9825 7466', banks: ['Swedbank', 'SEB', 'Handelsbanken', 'Nordea'] },
  { code: 'DK', name: 'Denmark', length: 18, defaultCurrency: 'DKK', placeholder: 'DK50 0040 0440 1162 43', banks: ['Danske Bank', 'Nordea', 'Jyske Bank'] },
  { code: 'NO', name: 'Norway', length: 15, defaultCurrency: 'NOK', placeholder: 'NO93 8601 1117 947', banks: ['DNB', 'Nordea', 'SpareBank 1'] },
  { code: 'FI', name: 'Finland', length: 18, defaultCurrency: 'EUR', placeholder: 'FI21 1234 5600 0007 85', banks: ['OP Financial Group', 'Nordea', 'Danske Bank'] },
  { code: 'CZ', name: 'Czechia', length: 24, defaultCurrency: 'CZK', placeholder: 'CZ65 0800 0000 1920 0014 5399', banks: ['Česká spořitelna', 'ČSOB', 'Komerční banka'] },
  { code: 'SK', name: 'Slovakia', length: 24, defaultCurrency: 'EUR', placeholder: 'SK31 1200 0000 1987 4263 7541', banks: ['Slovenská sporiteľňa', 'VÚB', 'Tatra banka'] },
  { code: 'HU', name: 'Hungary', length: 28, defaultCurrency: 'HUF', placeholder: 'HU42 1177 3016 1111 1018 0000 0000', banks: ['OTP Bank', 'K&H Bank', 'Erste Hungary'] },
  { code: 'RO', name: 'Romania', length: 24, defaultCurrency: 'RON', placeholder: 'RO49 AAAA 1B31 0075 9384 0000', banks: ['Banca Transilvania', 'BCR', 'BRD'] },
  { code: 'BG', name: 'Bulgaria', length: 22, defaultCurrency: 'BGN', placeholder: 'BG80 BNBG 9661 1020 3456 78', banks: ['UniCredit Bulbank', 'DSK Bank', 'UBB'] },
  { code: 'HR', name: 'Croatia', length: 21, defaultCurrency: 'EUR', placeholder: 'HR12 1001 0051 8630 0016 0', banks: ['Zagrebačka banka', 'PBZ', 'Erste Croatia'] },
  { code: 'SI', name: 'Slovenia', length: 19, defaultCurrency: 'EUR', placeholder: 'SI56 2633 0001 2039 086', banks: ['NLB', 'OTP banka Slovenija'] },
  { code: 'EE', name: 'Estonia', length: 20, defaultCurrency: 'EUR', placeholder: 'EE38 2200 2210 2014 5685', banks: ['Swedbank', 'SEB', 'LHV'] },
  { code: 'LV', name: 'Latvia', length: 21, defaultCurrency: 'EUR', placeholder: 'LV80 BANK 0000 4351 9500 1', banks: ['Swedbank', 'SEB', 'Citadele'] },
  { code: 'LT', name: 'Lithuania', length: 20, defaultCurrency: 'EUR', placeholder: 'LT12 1000 0111 0100 1000', banks: ['Swedbank', 'SEB', 'Luminor'] },
  { code: 'GR', name: 'Greece', length: 27, defaultCurrency: 'EUR', placeholder: 'GR16 0110 1250 0000 0001 2300 695', banks: ['National Bank of Greece', 'Alpha Bank', 'Eurobank', 'Piraeus Bank'] },
  { code: 'CY', name: 'Cyprus', length: 28, defaultCurrency: 'EUR', placeholder: 'CY17 0020 0128 0000 0012 0052 7600', banks: ['Bank of Cyprus', 'Hellenic Bank'] },
  { code: 'MT', name: 'Malta', length: 31, defaultCurrency: 'EUR', placeholder: 'MT84 MALT 0110 0001 2345 MTLCAST001S', banks: ['Bank of Valletta', 'HSBC Malta'] },
  { code: 'QA', name: 'Qatar', length: 29, defaultCurrency: 'QAR', placeholder: 'QA58 DOHB 0000 1234 5678 90AB CDEF G', banks: ['QNB', 'Doha Bank', 'QIB'] },
  { code: 'BH', name: 'Bahrain', length: 22, defaultCurrency: 'BHD', placeholder: 'BH67 BMAG 0000 1299 1234 56', banks: ['NBB', 'BBK', 'Ahli United Bank'] },
  { code: 'KW', name: 'Kuwait', length: 30, defaultCurrency: 'KWD', placeholder: 'KW81 CBKU 0000 0000 0000 1234 5601 01', banks: ['NBK', 'KFH', 'Gulf Bank'] },
  { code: 'TR', name: 'Turkey', length: 26, defaultCurrency: 'TRY', placeholder: 'TR33 0006 1005 1978 6457 8413 26', banks: ['Ziraat Bankası', 'İş Bankası', 'Garanti BBVA'] },
];

export const IBAN_LENGTH_MAP: Record<string, number> = Object.fromEntries(
  IBAN_COUNTRIES.map((c) => [c.code, c.length])
);

const IBAN_BANK_CODES: Record<string, { bank: string; bic?: string }> = {
  'DE:69450065': { bank: 'Sparkasse Schwarzwald-Baar', bic: 'SOLADES1VSS' },
  'DE:37040044': { bank: 'Commerzbank', bic: 'COBADEFFXXX' },
  'DE:10050000': { bank: 'Berliner Sparkasse', bic: 'BELADEBEXXX' },
  'DE:50010517': { bank: 'ING-DiBa', bic: 'INGDDEFFXXX' },
  'DE:10011001': { bank: 'N26', bic: 'NTSBDEB1XXX' },
  'DE:12030000': { bank: 'DKB (Deutsche Kreditbank)', bic: 'BYLADEM1001' },
  'DE:70070010': { bank: 'Deutsche Bank', bic: 'DEUTDEMMXXX' },
  'AE:033': { bank: 'Mashreq Bank', bic: 'BOMLAEAD' },
  'AE:026': { bank: 'Emirates NBD (ENBD)', bic: 'EBILAEAD' },
  'AE:040': { bank: 'RAKBANK', bic: 'NRAKAEAK' },
  'AE:003': { bank: 'ADCB', bic: 'ADCBAEAA' },
  'AE:035': { bank: 'First Abu Dhabi Bank (FAB)', bic: 'NBADAEAA' },
  'AE:024': { bank: 'Dubai Islamic Bank (DIB)', bic: 'DUIBAEAD' },
};

export function formatIbanGroups(raw: string, countryCode?: string): string {
  let clean = (raw || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const prefix = (countryCode || clean.slice(0, 2)).toUpperCase();
  const maxLen = IBAN_LENGTH_MAP[prefix] ?? 34;
  clean = clean.slice(0, maxLen);
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

export function maskIban(raw?: string): string {
  const clean = (raw || '').replace(/\s+/g, '').toUpperCase();
  if (clean.length <= 8) return clean;
  return `${clean.slice(0, 4)} … ${clean.slice(-4)}`;
}

export function detectBankFromIban(raw: string): { bank: string; bic?: string } | null {
  const clean = (raw || '').replace(/\s+/g, '').toUpperCase();
  if (clean.startsWith('DE') && clean.length >= 12) {
    const blz = clean.slice(4, 12);
    return IBAN_BANK_CODES[`DE:${blz}`] || null;
  }
  if (clean.startsWith('AE') && clean.length >= 7) {
    const bankCode = clean.slice(4, 7);
    return IBAN_BANK_CODES[`AE:${bankCode}`] || null;
  }
  return null;
}

export function validateIbanCountryAware(
  raw: string,
  expectedCountry?: string
): { valid: boolean; normalized: string; formatted: string; error: string } {
  const normalized = (raw || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const formatted = formatIbanGroups(normalized);

  if (!normalized) {
    return { valid: false, normalized, formatted, error: 'IBAN is required.' };
  }
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]*$/.test(normalized)) {
    return { valid: false, normalized, formatted, error: 'IBAN must start with a 2-letter country code and 2 digits.' };
  }

  const prefix = normalized.slice(0, 2);
  if (expectedCountry && prefix !== expectedCountry.toUpperCase()) {
    return {
      valid: false,
      normalized,
      formatted,
      error: `Selected country is ${expectedCountry.toUpperCase()}, but IBAN starts with ${prefix}.`,
    };
  }

  const reqLen = IBAN_LENGTH_MAP[prefix];
  if (reqLen !== undefined && normalized.length !== reqLen) {
    return {
      valid: false,
      normalized,
      formatted,
      error: `${prefix} IBAN must be ${reqLen} characters, you entered ${normalized.length}.`,
    };
  }
  if (normalized.length < 15 || normalized.length > 34) {
    return {
      valid: false,
      normalized,
      formatted,
      error: `IBAN length must be 15–34 characters (you entered ${normalized.length}).`,
    };
  }

  const rearranged = normalized.slice(4) + normalized.slice(0, 4);
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i);
    const chunk = code >= 65 && code <= 90 ? String(code - 55) : rearranged[i];
    for (let j = 0; j < chunk.length; j++) {
      remainder = (remainder * 10 + Number(chunk[j])) % 97;
    }
  }
  if (remainder !== 1) {
    return { valid: false, normalized, formatted, error: 'Invalid IBAN checksum (mod-97 failed).' };
  }
  return { valid: true, normalized, formatted, error: '' };
}

export function parseFlexibleDecimal(raw: string): number | null {
  const cleaned = (raw || '').trim().replace(/\u00a0/g, '').replace(/\s+/g, '');
  if (!cleaned) return null;
  let norm = cleaned;
  if (norm.includes(',') && norm.includes('.')) {
    if (norm.lastIndexOf(',') > norm.lastIndexOf('.')) {
      norm = norm.replace(/\./g, '').replace(',', '.');
    } else {
      norm = norm.replace(/,/g, '');
    }
  } else if (norm.includes(',')) {
    const parts = norm.split(',');
    norm = parts[parts.length - 1].length <= 2 ? norm.replace(',', '.') : norm.replace(/,/g, '');
  }
  const num = Number(norm);
  return Number.isFinite(num) ? num : null;
}

export function formatMoneyLocale(amount: string | number, currency = 'EUR'): string {
  const num = typeof amount === 'number' ? amount : parseFlexibleDecimal(String(amount)) ?? 0;
  try {
    return new Intl.NumberFormat('de-DE', {
      style: 'currency',
      currency: currency || 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${num.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
  }
}

export interface IsoCurrencyItem {
  code: string;
  symbol: string;
  name: string;
  favourite?: boolean;
}

const FAVOURITE_CURRENCIES = ['EUR', 'AED', 'USD', 'GBP', 'CHF', 'SAR'];

const FALLBACK_ISO_CURRENCIES: Array<[string, string, string]> = [
  ['EUR', '€', 'Euro'],
  ['AED', 'د.إ', 'United Arab Emirates Dirham'],
  ['USD', '$', 'US Dollar'],
  ['GBP', '£', 'British Pound'],
  ['CHF', 'CHF', 'Swiss Franc'],
  ['SAR', '﷼', 'Saudi Riyal'],
  ['AFN', '؋', 'Afghan Afghani'],
  ['ALL', 'L', 'Albanian Lek'],
  ['AMD', '֏', 'Armenian Dram'],
  ['AOA', 'Kz', 'Angolan Kwanza'],
  ['ARS', '$', 'Argentine Peso'],
  ['AUD', 'A$', 'Australian Dollar'],
  ['AWG', 'ƒ', 'Aruban Florin'],
  ['AZN', '₼', 'Azerbaijani Manat'],
  ['BAM', 'KM', 'Bosnia-Herzegovina Convertible Mark'],
  ['BBD', '$', 'Barbadian Dollar'],
  ['BDT', '৳', 'Bangladeshi Taka'],
  ['BGN', 'лв', 'Bulgarian Lev'],
  ['BHD', '.د.ب', 'Bahraini Dinar'],
  ['BIF', 'FBu', 'Burundian Franc'],
  ['BMD', '$', 'Bermudan Dollar'],
  ['BND', '$', 'Brunei Dollar'],
  ['BOB', 'Bs.', 'Bolivian Boliviano'],
  ['BRL', 'R$', 'Brazilian Real'],
  ['BSD', '$', 'Bahamian Dollar'],
  ['BTN', 'Nu.', 'Bhutanese Ngultrum'],
  ['BWP', 'P', 'Botswanan Pula'],
  ['BYN', 'Br', 'Belarusian Ruble'],
  ['BZD', 'BZ$', 'Belize Dollar'],
  ['CAD', 'CA$', 'Canadian Dollar'],
  ['CDF', 'FC', 'Congolese Franc'],
  ['CLP', '$', 'Chilean Peso'],
  ['CNY', '¥', 'Chinese Yuan'],
  ['COP', '$', 'Colombian Peso'],
  ['CRC', '₡', 'Costa Rican Colón'],
  ['CUP', '$', 'Cuban Peso'],
  ['CVE', '$', 'Cape Verdean Escudo'],
  ['CZK', 'Kč', 'Czech Koruna'],
  ['DJF', 'Fdj', 'Djiboutian Franc'],
  ['DKK', 'kr', 'Danish Krone'],
  ['DOP', 'RD$', 'Dominican Peso'],
  ['DZD', 'دج', 'Algerian Dinar'],
  ['EGP', 'E£', 'Egyptian Pound'],
  ['ERN', 'Nfk', 'Eritrean Nakfa'],
  ['ETB', 'Br', 'Ethiopian Birr'],
  ['FJD', '$', 'Fijian Dollar'],
  ['GEL', '₾', 'Georgian Lari'],
  ['GHS', '₵', 'Ghanaian Cedi'],
  ['GMD', 'D', 'Gambian Dalasi'],
  ['GNF', 'FG', 'Guinean Franc'],
  ['GTQ', 'Q', 'Guatemalan Quetzal'],
  ['GYD', '$', 'Guyanaese Dollar'],
  ['HKD', 'HK$', 'Hong Kong Dollar'],
  ['HNL', 'L', 'Honduran Lempira'],
  ['HTG', 'G', 'Haitian Gourde'],
  ['HUF', 'Ft', 'Hungarian Forint'],
  ['IDR', 'Rp', 'Indonesian Rupiah'],
  ['ILS', '₪', 'Israeli New Shekel'],
  ['INR', '₹', 'Indian Rupee'],
  ['IQD', 'ع.د', 'Iraqi Dinar'],
  ['IRR', '﷼', 'Iranian Rial'],
  ['ISK', 'kr', 'Icelandic Króna'],
  ['JMD', 'J$', 'Jamaican Dollar'],
  ['JOD', 'JD', 'Jordanian Dinar'],
  ['JPY', '¥', 'Japanese Yen'],
  ['KES', 'KSh', 'Kenyan Shilling'],
  ['KGS', 'с', 'Kyrgystani Som'],
  ['KHR', '៛', 'Cambodian Riel'],
  ['KMF', 'CF', 'Comorian Franc'],
  ['KRW', '₩', 'South Korean Won'],
  ['KWD', 'KD', 'Kuwaiti Dinar'],
  ['KYD', '$', 'Cayman Islands Dollar'],
  ['KZT', '₸', 'Kazakhstani Tenge'],
  ['LAK', '₭', 'Laotian Kip'],
  ['LBP', 'ل.ل', 'Lebanese Pound'],
  ['LKR', 'Rs', 'Sri Lankan Rupee'],
  ['LRD', '$', 'Liberian Dollar'],
  ['LSL', 'L', 'Lesotho Loti'],
  ['LYD', 'LD', 'Libyan Dinar'],
  ['MAD', 'MAD', 'Moroccan Dirham'],
  ['MDL', 'L', 'Moldovan Leu'],
  ['MGA', 'Ar', 'Malagasy Ariary'],
  ['MKD', 'ден', 'Macedonian Denar'],
  ['MMK', 'K', 'Myanmar Kyat'],
  ['MNT', '₮', 'Mongolian Tugrik'],
  ['MOP', 'MOP$', 'Macanese Pataca'],
  ['MRU', 'UM', 'Mauritanian Ouguiya'],
  ['MUR', '₨', 'Mauritian Rupee'],
  ['MVR', 'Rf', 'Maldivian Rufiyaa'],
  ['MWK', 'MK', 'Malawian Kwacha'],
  ['MXN', 'MX$', 'Mexican Peso'],
  ['MYR', 'RM', 'Malaysian Ringgit'],
  ['MZN', 'MT', 'Mozambican Metical'],
  ['NAD', '$', 'Namibian Dollar'],
  ['NGN', '₦', 'Nigerian Naira'],
  ['NIO', 'C$', 'Nicaraguan Córdoba'],
  ['NOK', 'kr', 'Norwegian Krone'],
  ['NPR', '₨', 'Nepalese Rupee'],
  ['NZD', 'NZ$', 'New Zealand Dollar'],
  ['OMR', '﷼', 'Omani Rial'],
  ['PAB', 'B/.', 'Panamanian Balboa'],
  ['PEN', 'S/.', 'Peruvian Sol'],
  ['PGK', 'K', 'Papua New Guinean Kina'],
  ['PHP', '₱', 'Philippine Peso'],
  ['PKR', '₨', 'Pakistani Rupee'],
  ['PLN', 'zł', 'Polish Złoty'],
  ['PYG', '₲', 'Paraguayan Guarani'],
  ['QAR', '﷼', 'Qatari Riyal'],
  ['RON', 'lei', 'Romanian Leu'],
  ['RSD', 'дин.', 'Serbian Dinar'],
  ['RUB', '₽', 'Russian Ruble'],
  ['RWF', 'RF', 'Rwandan Franc'],
  ['SBD', '$', 'Solomon Islands Dollar'],
  ['SCR', '₨', 'Seychellois Rupee'],
  ['SDG', 'ج.س.', 'Sudanese Pound'],
  ['SEK', 'kr', 'Swedish Krona'],
  ['SGD', 'S$', 'Singapore Dollar'],
  ['SLE', 'Le', 'Sierra Leonean Leone'],
  ['SOS', 'S', 'Somali Shilling'],
  ['SRD', '$', 'Surinamese Dollar'],
  ['SSP', '£', 'South Sudanese Pound'],
  ['STN', 'Db', 'São Tomé and Príncipe Dobra'],
  ['SYP', '£', 'Syrian Pound'],
  ['SZL', 'E', 'Swazi Lilangeni'],
  ['THB', '฿', 'Thai Baht'],
  ['TJS', 'ЅМ', 'Tajikistani Somoni'],
  ['TMT', 'T', 'Turkmenistani Manat'],
  ['TND', 'د.ت', 'Tunisian Dinar'],
  ['TOP', 'T$', 'Tongan Paʻanga'],
  ['TRY', '₺', 'Turkish Lira'],
  ['TTD', 'TT$', 'Trinidad & Tobago Dollar'],
  ['TWD', 'NT$', 'New Taiwan Dollar'],
  ['TZS', 'TSh', 'Tanzanian Shilling'],
  ['UAH', '₴', 'Ukrainian Hryvnia'],
  ['UGX', 'USh', 'Ugandan Shilling'],
  ['UYU', '$U', 'Uruguayan Peso'],
  ['UZS', 'soʻm', 'Uzbekistani Som'],
  ['VES', 'Bs.S', 'Venezuelan Bolívar'],
  ['VND', '₫', 'Vietnamese Dong'],
  ['VUV', 'VT', 'Vanuatu Vatu'],
  ['WST', 'WS$', 'Samoan Tala'],
  ['XAF', 'FCFA', 'Central African CFA Franc'],
  ['XCD', 'EC$', 'East Caribbean Dollar'],
  ['XOF', 'CFA', 'West African CFA Franc'],
  ['XPF', 'CFPF', 'CFP Franc'],
  ['YER', '﷼', 'Yemeni Rial'],
  ['ZAR', 'R', 'South African Rand'],
  ['ZMW', 'ZK', 'Zambian Kwacha'],
  ['ZWL', '$', 'Zimbabwean Dollar'],
];

let _cachedCurrencies: IsoCurrencyItem[] | null = null;

export function getAllIsoCurrencies(): IsoCurrencyItem[] {
  if (_cachedCurrencies) return _cachedCurrencies;

  const map = new Map<string, IsoCurrencyItem>();
  for (const [code, symbol, name] of FALLBACK_ISO_CURRENCIES) {
    map.set(code, { code, symbol, name, favourite: FAVOURITE_CURRENCIES.includes(code) });
  }

  try {
    const intlAny = Intl as any;
    if (typeof intlAny.supportedValuesOf === 'function') {
      const codes: string[] = intlAny.supportedValuesOf('currency');
      const dn = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'currency' }) : null;
      for (const code of codes) {
        if (!map.has(code)) {
          let sym = code;
          try {
            const parts = new Intl.NumberFormat('en', { style: 'currency', currency: code }).formatToParts(0);
            sym = parts.find((p) => p.type === 'currency')?.value || code;
          } catch {}
          map.set(code, {
            code,
            symbol: sym,
            name: dn?.of(code) || code,
            favourite: FAVOURITE_CURRENCIES.includes(code),
          });
        }
      }
    }
  } catch {
    // fallback list already populated
  }

  const favs: IsoCurrencyItem[] = [];
  for (const code of FAVOURITE_CURRENCIES) {
    const item = map.get(code);
    if (item) favs.push(item);
  }
  const rest = Array.from(map.values())
    .filter((c) => !FAVOURITE_CURRENCIES.includes(c.code))
    .sort((a, b) => a.code.localeCompare(b.code));

  _cachedCurrencies = [...favs, ...rest];
  return _cachedCurrencies;
}

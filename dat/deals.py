"""Deal terms and stated reasons -> data/capital/deals.csv, terms.csv, reasons.csv. stdlib only.

Read by hand from the filings, then checked by machine: every value below carries the filing's own words, and the build
raises unless that quote is in the cited document and the value's digits are in the quote. A term the filings read here do
not give is left out, never estimated. Derived figures (premium, fee dollars) are computed in dat/capital.py, not typed.
"""
import html, re, sys
from dat.backers import A, RESALE, write
from dat.edgar import fetch
from dat.investors import BASIS, group_of

FIELDS = {  # field: unit
    'price': 'USD per share', 'market_price': 'USD per share', 'resale_price': 'USD per share', 'gross_usd': 'USD',
    'net_usd': 'USD', 'units': 'shares', 'warrant_units': 'shares', 'warrant_strike': 'USD per share',
    'agent': 'name', 'fee_terms': 'text', 'agent_fee_pct': '% of gross proceeds', 'agent_fee_usd': 'USD', 'agent_warrants': 'shares',
    'investors': 'count', 'program_usd': 'USD', 'coupon_pct': '% a year', 'conversion_price': 'USD per share',
    'issue_pct': '% of principal', 'lead_warrants_pct': '% of PIPE shares', 'advisor_pct': '% of PIPE shares',
}
S, B, M = f'{A}/1981535', f'{A}/1829311', f'{A}/1050446'
F, H, D = f'{A}/38264', f'{A}/1610853', f'{A}/1805526'
U, X, T, N = f'{A}/1775194', f'{A}/2070457', f'{A}/1920406', f'{A}/1946573'
SBET_PIPE, SBET_RESALE = f'{S}/000164117225013081/form8-k.htm', f'{S}/000164117225014878/forms-3asr.htm'
BMNR_PIPE, BMNR_RESALE = f'{B}/000168316825004929/bitmine_8k.htm', f'{B}/000164117225021194/forms-3asr.htm'
BMNR_RD, BMNR_10K = f'{B}/000149315225014391/form424b5.htm', f'{B}/000162828026072846/bmnr-20260831.htm'
STRC = f'{M}/000119312525165531/d852456d424b5.htm'
FWDI_PIPE, FWDI_CLOSE = f'{F}/000168316825006734/forward_8k.htm', f'{F}/000168316825006838/forward_8k.htm'
HSDT_PIPE, HSDT_RD = f'{H}/000110465925089774/tm2526070d1_8k.htm', f'{H}/000161085326000010/solana-rdoprosuppseptember.htm'
DFDV_AUG, UPXI_PIPE = f'{D}/000095017025111256/dfdv-20250824.htm', f'{U}/000147793225002944/upxi_8k.htm'
UPXI_FEB, ASST_PIPE = f'{U}/000147793226000712/upxi_8k.htm', f'{T}/000121390025047570/ea0243449-8k425_asset.htm'
NAKA_PIPE, XXI_NOTES = f'{N}/000121390025041722/ea0241620-8k_kindly.htm', f'{X}/000121390026040725/ea0285344-424b3_twenty.htm'

# (id, firm, date, kind, title, url, [(field, value, quote[, url]), ...])
DEALS = [
    ('SBET-2025-05-PIPE', 'SBET', '2025-05-26', 'PIPE', 'May 2025 PIPE', SBET_PIPE, [
        ('price', 6.15, 'at an offering price of $6.15 per share'),
        ('market_price', 6.72, '$6.72, which is equal to the consolidated closing bid price of the Common Stock on May 23, 2025'),
        ('units', 58699760, 'an aggregate of (i) 58,699,760 shares of common stock'),
        ('warrant_units', 10400553, 'to purchase up to an aggregate of 10,400,553 shares of Common Stock'),
        ('gross_usd', 424998961, '424998961', f'{S}/000164117225014375/primary_doc.xml'),
        ('investors', 108, '<totalNumberAlreadyInvested>108</totalNumberAlreadyInvested>', f'{S}/000164117225014375/primary_doc.xml'),
        ('agent', 'A.G.P./Alliance Global Partners', 'acted as the sole placement agent in connection with the Offering'),
        ('agent_fee_usd', 18975000, '18975000', f'{S}/000164117225014375/primary_doc.xml'),
        ('agent_warrants', 2764013, 'to purchase up to 2,764,013 shares of Common Stock (equal to 4.0% of the securities sold in the offering)'),
        ('resale_price', 37.07, 'On June 11, 2025, the closing price as reported on Nasdaq was $37.07 per share', SBET_RESALE)]),
    ('SBET-2025-05-ATM', 'SBET', '2025-05-30', 'At-the-market', 'At-the-market program', f'{S}/000164117225020054/form8-k.htm', [
        ('program_usd', 6000000000, 'increase the number of Shares that may be sold in the ATM Offering to $6,000,000,000'),
        ('agent', 'A.G.P.; four more banks from Aug 19, 2025', 'to add Canaccord Genuity, SOCIETE GENERALE, B. Riley, and Citizens as additional sales agents', f'{S}/000164117225024925/form8-k.htm'),
        ('fee_terms', 'After July 17, 2025: 2.5% on the first $1.0 billion, then 2.0%; 4.0% on forward sales', '2.5% of the gross sales price per Share on the first $1.0 billion of Shares sold of the ATM Sales Increase and 2.0% of the gross sales price per Share on all sales of Shares thereafter sold by means of the ATM Offering, and the Agent will be entitled to compensation at a commission rate of 4.0% for forward sales'),
        ('gross_usd', 2147072919, 'As of September 30, 2025, we had raised total gross proceeds of $2,147,072,919 from sales of shares under our ATM Sales Agreements',
         f'{S}/000149315225021970/form10-q.htm')]),
    ('SBET-2025-08-06-RD', 'SBET', '2025-08-06', 'Registered direct', 'August 6, 2025 registered direct', f'{S}/000164117225022680/form8-k.htm', [
        ('price', 19.50, 'The price per Share was $19.50'),
        ('market_price', 22.14, 'On August 6, 2025, the last reported sale price of our Common Stock on Nasdaq was $22.14 per share', f'{S}/000164117225022677/form424b5.htm'),
        ('units', 10256411, 'an aggregate of 10,256,411 shares'),
        ('gross_usd', 200000000, 'were approximately $200 million'),
        ('agent', 'A.G.P. and Societe Generale', 'as lead placement agent and SG Americas Securities, LLC, as co-placement agent'),
        ('agent_fee_pct', 5.0, 'a cash fee equal to 5.0% of the aggregate gross proceeds')]),
    ('SBET-2025-08-10-RD', 'SBET', '2025-08-10', 'Registered direct', 'August 10, 2025 registered direct', f'{S}/000164117225023115/form8-k.htm', [
        ('price', 21.76, 'The price per Share was $21.76'),
        ('market_price', 23.92, 'On August 8, 2025, the last reported sale price of our Common Stock on Nasdaq was $23.92 per share', f'{S}/000164117225023114/form424b5.htm'),
        ('units', 18382353, 'an aggregate of 18,382,353 shares'),
        ('gross_usd', 400000000, 'were approximately $400 million'),
        ('agent', 'A.G.P./Alliance Global Partners', 'as sole placement agent'),
        ('agent_fee_pct', 2.5, 'a cash fee equal to 2.5% of the aggregate gross proceeds')]),
    ('SBET-2025-10-RD', 'SBET', '2025-10-15', 'Registered direct', 'October 2025 registered direct', f'{S}/000149315225018379/form8-k.htm', [
        ('price', 17.00, 'The price per Share was $17.00'),
        ('market_price', 15.15, 'On October 15, 2025, the last reported sale price of our Common Stock on Nasdaq was $15.15 per share', f'{S}/000149315225018377/form424b5.htm'),
        ('units', 4500000, 'an aggregate of 4,500,000 shares'),
        ('gross_usd', 76500000, 'were approximately $76.5 million'),
        ('warrant_units', 4500000, 'to purchase up to an additional 4,500,000 shares of Common Stock at an exercise price of $17.50'),
        ('warrant_strike', 17.50, 'at an exercise price of $17.50 (the “Premium Purchase Contract”'),
        ('agent', 'A.G.P./Alliance Global Partners', 'as sole placement agent'),
        ('agent_fee_pct', 2.0, 'a cash fee equal to 2.0% of the aggregate gross proceeds')]),
    ('SBET-2026-06-RD', 'SBET', '2026-06-22', 'Registered direct', 'June 2026 registered direct', f'{S}/000149315226029804/form8-k.htm', [
        ('price', 7.49, 'The price per Share was $7.49'),
        ('market_price', 5.29, 'On June 18, 2026, the last reported sale price of our Common Stock on Nasdaq was $5.29 per share', f'{S}/000149315226029734/form424b5.htm'),
        ('units', 10013351, 'an aggregate of 10,013,351 shares'),
        ('gross_usd', 75000000, 'were approximately $75 million'),
        ('warrant_units', 10013351, '10,013,351 warrants to purchase up to 10,013,351 shares of Common Stock'),
        ('warrant_strike', 8.15, 'Each Warrant has an exercise price of $8.15 per share'),
        ('agent', 'A.G.P./Alliance Global Partners', 'as sole placement agent'),
        ('agent_fee_pct', 2.0, 'a cash fee equal to 2.0% of the aggregate gross proceeds')]),
    ('BMNR-2025-06-PIPE', 'BMNR', '2025-06-30', 'PIPE', 'June 2025 PIPE', BMNR_PIPE, [
        ('price', 4.50, 'at an offering price of $4.50 per share'),
        ('units', 45113714, '45,113,714 shares (the “PIPE Shares”)', BMNR_RESALE),
        ('warrant_units', 11006444, 'to purchase up to an aggregate of 11,006,444 shares of Common Stock'),
        ('agent', 'ThinkEquity', 'is acting as the sole placement agent in connection with the Offerings'),
        ('agent_fee_pct', 2.5, 'a cash placement fee equal to 2.5% of the aggregate purchase price'),
        ('agent_warrants', 1231945, 'to purchase up to 1,231,945 shares of Common Stock with an exercise price per share equal to $5.40', BMNR_RESALE),
        ('resale_price', 39.80, 'On July 25, 2025, the closing price as reported on NYSE American was $39.80 per share', BMNR_RESALE)]),
    ('BMNR-2025-07-ATM', 'BMNR', '2025-07-09', 'At-the-market', 'At-the-market program (year to August 31, 2026)', BMNR_10K, [
        ('program_usd', 24500000000, 'aggregate sales of up to $24.5 billion of our common stock'),
        ('agent', 'Cantor and ThinkEquity', 'with each of Cantor Fitzgerald & Co. (“ Cantor ”) and ThinkEquity LLC', f'{B}/000164117225018433/form8-k.htm'),
        ('fee_terms', 'Up to 3.0%', 'a commission of up to 3.0% of the gross proceeds', f'{B}/000164117225018433/form8-k.htm'),
        ('gross_usd', 13201500000, 'for aggregate gross proceeds of $13,201.5 million'),
        ('net_usd', 12940800000, 'net proceeds of $12,940.8 million')]),
    ('BMNR-2025-09-RD', 'BMNR', '2025-09-22', 'Registered direct', 'September 2025 registered direct', BMNR_RD, [
        ('price', 70.00, '5,217,715 shares (the “ Shares ”) of the Company’s common stock, $0.0001 par value per share (the “ Common Stock ”) at a price of $70.00 per share', f'{B}/000149315225014392/form8-k.htm'),
        ('market_price', 61.29, 'On September 19, 2025, the closing price of our Common Stock as reported on NYSE American was $61.29 per share'),
        ('units', 5217715, 'an aggregate of (i) 5,217,715 shares', f'{B}/000149315225014392/form8-k.htm'),
        ('gross_usd', 365240050, 'Public offering price $ 70.000 $ 365,240,050.00'),
        ('warrant_units', 10435430, 'to purchase up to 10,435,430 shares of Common Stock', f'{B}/000149315225014392/form8-k.htm'),
        ('warrant_strike', 87.50, 'at a price of $87.50 per Warrant Share', f'{B}/000149315225014392/form8-k.htm'),
        ('agent', 'Moelis & Company', 'We have engaged Moelis & Company LLC to act as sole placement agent'),
        ('agent_fee_usd', 11870301.62, 'Placement agent fees(2) $ 2.275 $ 11,870,301.62')]),
    ('BMNR-2026-06-PREF', 'BMNR', '2026-06-04', 'Preferred stock', 'BMNP 9.50% preferred', f'{B}/000149315226027502/form8-k.htm', [
        ('price', 80.00, 'at a public offering price of $80.00 per share'),
        ('units', 3500000, 'of 3,500,000 shares'),
        ('coupon_pct', 9.50, '9.50% Series A Perpetual Preferred Stock'),
        ('agent', 'Moelis and Cantor', 'with Moelis & Company LLC and Cantor Fitzgerald & Co. (the “ Underwriters ”)'),
        ('gross_usd', 280000000, 'received gross proceeds of $280.0 million', BMNR_10K),
        ('net_usd', 271500000, 'net proceeds of $271.5 million after issuance costs', BMNR_10K)]),
    ('MSTR-2025-07-STRC', 'MSTR', '2025-07-25', 'Preferred stock', 'STRC preferred offering', STRC, [
        ('price', 90.00, 'Public Offering Price $ 90.00 per share of STRC Stock'),
        ('units', 28011111, '28,011,111 shares of STRC Stock'),
        ('gross_usd', 2520999990, 'Public offering price $ 90.00 $ 2,520,999,990'),
        ('agent_fee_usd', 46211312, 'Underwriting discount and commissions(1) $ 1.6497 $ 46,211,312'),
        ('coupon_pct', 9.00, 'The initial regular dividend rate will be 9.00% per annum')]),
    ('MSTR-2025-11-ATM', 'MSTR', '2025-11-04', 'At-the-market', 'Common and preferred at-the-market programs', f'{M}/000119312525263653/d87896d424b2.htm', [
        ('fee_terms', 'Up to 2.0%', 'will be up to 2.0% of the gross proceeds of any securities sold under the Sales Agreement')]),
    ('FWDI-2025-09-PIPE', 'FWDI', '2025-09-06', 'PIPE', 'September 2025 PIPE', FWDI_PIPE, [
        ('price', 18.50, 'at an offering price of $18.50'),
        ('units', 77144562, 'an aggregate of (i) 77,144,562 shares', FWDI_CLOSE),
        ('warrant_units', 12031364, 'to purchase up to an aggregate of 12,031,364 shares of Common Stock', FWDI_CLOSE),
        ('gross_usd', 1650000000, 'aggregate gross proceeds of approximately $1.65 billion', FWDI_CLOSE),
        ('agent', 'Cantor and Galaxy Digital Partners', 'have agreed to serve as the Company’s placement agents in connection with the Private Placement'),
        ('fee_terms', '5% of the first $1.0 billion, then 3.75%', '(i) 5% of the first $1.0 billion of the aggregate gross proceeds (the “ Gross Proceeds ”) raised in the Private Placement plus (ii) 3.75% of any Gross Proceeds'),
        ('lead_warrants_pct', 10.0, '(the “ Lead Investor Warrants ”) equal to 10% of the PIPE Shares'),
        ('advisor_pct', 5.0, '(the “ Advisor Warrants ”) equal to 5% of the PIPE Shares'),
        ('resale_price', 14.39, 'On October 31, 2025, the last reported sale price of our common stock on The Nasdaq Capital Market was $14.39 per share',
         f'{F}/000168316825007923/forward_424b5-resale.htm')]),
    ('FWDI-2026-09-RD', 'FWDI', '2026-09-22', 'Registered direct', 'September 2026 registered direct', f'{F}/000168316826007389/forward_8k.htm', [
        ('price', 8.00, 'at an offering price of $8.00'),
        ('market_price', 8.60, 'On September 22, 2026, the last reported sale price of our Common Stock on The Nasdaq Capital Market was $8.60 per share', f'{F}/000168316826007369/forward_424b5.htm'),
        ('units', 3125000, 'an aggregate of 3,125,000 shares'),
        ('gross_usd', 25000000, 'gross proceeds from the Offering of approximately $25,000,000'),
        ('agent', 'A.G.P./Alliance Global Partners', 'with A.G.P./Alliance Global Partners (the “Placement Agent”)'),
        ('agent_fee_pct', 5.0, 'a cash fee of 5% of the gross proceeds')]),
    ('HSDT-2025-09-PIPE', 'HSDT', '2025-09-15', 'PIPE', 'September 2025 PIPE', HSDT_PIPE, [
        ('price', 6.881, 'at an offering price of $6.881 per Cash Share'),
        ('units', 37825277, 'up to (i) 37,825,277 shares of Class A common stock (the “PIPE Shares”)', f'{H}/000110465925100503/tm2528985-1_s3asr.htm'),
        ('gross_usd', 518400000, 'we received total gross proceeds of approximately $518.4 million', f'{H}/000110465926037194/hsdt-20251231x10k.htm'),
        ('warrant_units', 73941189, '73,941,189 shares of Common Stock (the “Stapled Warrant Shares”)', f'{H}/000110465925100503/tm2528985-1_s3asr.htm'),
        ('warrant_strike', 10.134, 'at an exercise price of $10.134 per Cash Stapled Warrant'),
        ('resale_price', 10.11, 'On October 16, 2025, the last reported sale price of our Common Stock on Nasdaq was $10.11 per share', f'{H}/000110465925100503/tm2528985-1_s3asr.htm')]),
    ('HSDT-2026-09-RD', 'HSDT', '2026-09-30', 'Registered direct', 'September 2026 registered direct', HSDT_RD, [
        ('price', 3.433, 'at a purchase price of $3.433 per share'),
        ('market_price', 2.86, 'On September 29, 2026, the last reported sale price of our Class A common stock on Nasdaq was $2.86 per share'),
        ('units', 4369356, '4,369,356 shares of our Class A common stock'),
        ('warrant_units', 4369356, 'to purchase up to an aggregate of 4,369,356 shares'),
        ('warrant_strike', 3.776, 'with an exercise price of $3.776 per Class A common stock'),
        ('agent', 'Clear Street', 'We engaged Clear Street LLC to act as our exclusive placement agent'),
        ('gross_usd', 14999999.15, 'Offering Price $3.433 $3.776 $14,999,999.15'),
        ('agent_fee_usd', 599999.97, 'Placement Agent Fees (1) $0.137 — $599,999.97')]),
    ('DFDV-2025-04-NOTES-PIPE', 'DFDV', '2025-04-04', 'Convertible notes', 'April 2025 convertible notes', f'{D}/000121390025029172/ea0237322-8k_janover.htm', [
        ('gross_usd', 41950000, 'issued to the Investors $41,950,000'),
        ('conversion_price', 9.74, 'The conversion price has been set at $9.74 (as adjusted for the Stock Split)', f'{D}/000121390025046229/ea0241653-s3a1_defi.htm')]),
    ('DFDV-2025-07-NOTES', 'DFDV', '2025-07-01', 'Convertible notes', 'July 2025 convertible notes', f'{D}/000121390025061793/ea0248227-8k_defi.htm', [
        ('gross_usd', 112500000, 'The aggregate principal amount of notes sold in the offering was $112.5 million'),
        ('net_usd', 108100000, 'were approximately $108.1 million after deducting the Initial Purchasers’ discounts'),
        ('coupon_pct', 5.50, '5.50% Convertible Senior Notes due 2030'),
        ('agent', 'Cantor', 'Cantor Fitzgerald & Co., as representative of the several initial purchasers')]),
    ('DFDV-2025-08-PIPE', 'DFDV', '2025-08-24', 'PIPE', 'August 2025 PIPE', DFDV_AUG, [
        ('price', 12.50, 'The purchase price for one share of Common Stock was $12.50'),
        ('units', 4187953, '4,187,953 shares'),
        ('warrant_units', 5812089, 'to acquire up to 5,812,089 shares'),
        ('gross_usd', 125000000, 'approximately $125.0 million total purchase price'),
        ('agent', 'Cantor', 'with Cantor Fitzgerald & Co., as placement agent'),
        ('fee_terms', '6.0%, leaving out money from certain investors', 'a cash fee equal to 6.0% of the gross proceeds from any sale of securities, excluding the gross proceeds received from certain investors')]),
    ('UPXI-2025-04-PIPE', 'UPXI', '2025-04-20', 'PIPE', 'April 2025 PIPE', UPXI_PIPE, [
        ('price', 2.28, 'at an offering price of $2.28 per share'),
        ('units', 35970383, '35,970,383 shares of common stock'),
        ('warrant_units', 7889266, 'to purchase 7,889,266 shares of Common Stock'),
        ('gross_usd', 100000000, 'aggregate gross proceeds to the Company of $100 million'),
        ('agent', 'A.G.P./Alliance Global Partners', 'acted as the sole placement agent in connection with the offering'),
        ('fee_terms', '7.0% of the cash raised', 'a cash fee equal to 7.0% of the gross cash proceeds'),
        ('resale_price', 12.77, 'On May 21, 2025, the closing price as reported on the Nasdaq was $12.77 per share', f'{U}/000147793225004766/upxi_424b3.htm')]),
    ('UPXI-2025-07-PIPE', 'UPXI', '2025-07-11', 'PIPE', 'July 2025 PIPE', f'{U}/000147793225005090/upxi_8k.htm', [
        ('price', 4.00, 'at an offering price of $4.00 per share (and at a price of $4.94 per share for certain members of the Company\'s Management'),
        ('units', 12457186, '12,457,186 shares of common stock'),
        ('agent', 'A.G.P./Alliance Global Partners', 'acted as the sole placement agent in connection with the Equity Offering'),
        ('gross_usd', 50000000, 'aggregate gross proceeds to the Company of $50 million'),
        ('fee_terms', '5.0% of the cash raised', 'a cash fee equal to 5.0% of the gross cash proceeds')]),
    ('UPXI-2025-07-NOTES', 'UPXI', '2025-07-16', 'Convertible notes', 'July 2025 secured convertible notes, paid in SOL', f'{U}/000147793225005150/upxi_8k.htm', [
        ('gross_usd', 151169169, 'original principal amount of $151,169,169'),
        ('coupon_pct', 2.0, 'two percent (2%) per annum'),
        ('conversion_price', 4.25, 'at a conversion price of $4.25 per share')]),
    ('UPXI-2025-11-PIPE', 'UPXI', '2025-11-26', 'PIPE', 'November 2025 PIPE', f'{U}/000147793225008713/upxi_8k.htm', [
        ('price', 3.04, 'representing a purchase price of $3.04 per share of Common Stock and accompanying Warrant'),
        ('units', 3289474, '3,289,474 shares of common stock'),
        ('gross_usd', 10000000, 'an aggregate purchase price of $10,000,000'),
        ('warrant_units', 3289474, 'to purchase up to 3,289,474 shares of Common Stock'),
        ('warrant_strike', 4.00, 'at an exercise price of $4.00 per Warrant Share'),
        ('agent', 'A.G.P./Alliance Global Partners', 'acted as the sole placement agent'),
        ('fee_terms', '5.0% of the cash raised', 'a cash fee equal to 5.0% of the gross cash proceeds')]),
    ('UPXI-2026-02-RD', 'UPXI', '2026-02-06', 'Registered direct', 'February 2026 registered direct', UPXI_FEB, [
        ('price', 1.17, 'at a combined offering price of $1.17 per share of Common Stock and accompanying Warrant'),
        ('market_price', 1.09, 'On February 6, 2026, the last reported sales price of our Common Stock on The Nasdaq Capital Market was $1.09 per share', f'{U}/000147793226000694/upxi_424b5.htm'),
        ('units', 6337000, '6,337,000 shares'),
        ('gross_usd', 7400000, 'gross proceeds of approximately $7.4 million'),
        ('warrant_units', 6337000, 'to purchase up to 6,337,000 shares of Common Stock'),
        ('warrant_strike', 1.50, 'Each Warrant has an exercise price of $1.50 per Warrant Share'),
        ('agent', 'A.G.P./Alliance Global Partners', 'which acted as the exclusive placement agent'),
        ('agent_fee_pct', 5.0, 'a cash fee equal to 5.0% of the gross proceeds')]),
    ('ASST-2025-05-PIPE', 'ASST', '2025-05-26', 'PIPE', 'May 2025 PIPE', ASST_PIPE, [
        ('price', 1.35, 'at a price of $1.35 per share'),
        ('units', 346043350, 'an aggregate of 346,043,350 shares'),
        ('gross_usd', 750300000, 'aggregate gross proceeds from the Private Placement of approximately $750.3 million'),
        ('warrant_units', 555814812, '555,814,812 warrants to purchase shares of Class A Common Stock'),
        ('warrant_strike', 1.35, 'Each Traditional Warrant to be issued in the Private Placement will have an exercise price of $1.35 per share'),
        ('agent', 'Cantor', 'Cantor Fitzgerald & Co. acted as lead placement agent for the Private Placement'),
        ('resale_price', 1.81, 'On October 9, 2025, the last reported sale price of our Class A Common Stock on the NASDAQ Global Market was $1.81 per share', f'{T}/000114036125037938/ny20056805x1_424b7.htm')]),
    ('ASST-2025-11-PREF', 'ASST', '2025-11-05', 'Preferred stock', 'SATA preferred offering', f'{T}/000114036125041295/ny20056805x8_8k.htm', [
        ('price', 80.00, 'at a public offering price of $80 per share'),
        ('units', 2000000, 'of 2,000,000 shares'),
        ('coupon_pct', 12.00, 'The initial monthly regular dividend rate per annum is 12.00%'),
        ('net_usd', 149300000, 'The net proceeds from the Offering were approximately $149.3 million'),
        ('agent', 'Barclays and Cantor', 'with Barclays Capital Inc. and Cantor Fitzgerald & Co., as the joint book-running managers')]),
    ('NAKA-2025-05-PIPE', 'NAKA', '2025-05-12', 'PIPE', 'May 2025 PIPE', NAKA_PIPE, [
        ('price', 1.12, 'at a purchase price of $1.12 per share'),
        ('gross_usd', 510000000, 'in an aggregate amount of $510 million'),
        ('resale_price', 3.95, 'On September 11, 2025, the last reported sale price of our Common Stock on Nasdaq was $3.95 per share', f'{N}/000121390025087372/ea0257133-s3asr_kindly.htm')]),
    ('NAKA-2025-06-PIPE', 'NAKA', '2025-06-19', 'PIPE', 'June 2025 PIPE', f'{N}/000164117225015752/form8-k.htm', [
        ('price', 5.00, 'at a purchase price of $5.00 per share'),
        ('units', 10300000, 'up to 10,300,000 shares'),
        ('gross_usd', 51500000, 'in an aggregate amount of approximately $51.5 million')]),
    ('NAKA-2025-05-NOTE', 'NAKA', '2025-05-12', 'Convertible notes', 'Secured convertible debenture to Yorkville', NAKA_PIPE, [
        ('gross_usd', 200000000, 'in aggregate principal amount of $200.0 million'),
        ('issue_pct', 96, 'equal to 96% of the Principal Amount'),
        ('conversion_price', 2.80, 'at an initial conversion price of $2.80')]),
    ('XXI-2025-04-NOTES', 'XXI', '2025-04-22', 'Convertible notes', '1.00% secured convertible notes due 2030', XXI_NOTES, [
        ('gross_usd', 486500000, 'the Convertible Notes is $486.5 million'),
        ('coupon_pct', 1.00, 'accrue interest at a rate of 1.00% per annum')]),
    ('XXI-2025-04-PIPE', 'XXI', '2025-04-22', 'PIPE', 'April 2025 equity PIPE', XXI_NOTES, [
        ('price', 10.00, 'purchased, the April Equity PIPE Shares for an aggregate purchase price of $200 million ($10.00 per share)'),
        ('gross_usd', 200000000, 'aggregate purchase price of $200 million')]),
    ('XXI-2025-06-PIPE', 'XXI', '2025-06-19', 'PIPE', 'June 2025 equity PIPE', XXI_NOTES, [
        ('price', 21.00, 'purchased, the June Equity PIPE Shares for an aggregate purchase price of $165 million ($21.00 per share)'),
        ('gross_usd', 165000000, 'aggregate purchase price of $165 million')]),
]

HB_SBET_AUG, HB_SBET_NOV = f'{S}/000091957426005315/primary_doc.xml', f'{S}/000091957426007948/primary_doc.xml'
LUBIN, LUBIN2 = f'{S}/000164117225014202/primary_doc.xml', f'{S}/000149315226046897/primary_doc.xml'
MC = f'{F}/000110465926041001/primary_doc.xml'
# (investor slug, firm, date, basis, statement, quote, url). basis: stated = the filing says why, or says what was done;
# inferred = this project's reading of a fact in the filing. The quote is the fact; the statement is the reading.
REASONS = [
    ('consensys', 'SBET', '2025-06-06', 'stated', 'Its stated plan: work with SharpLink on an ETH treasury, as advisor and through a board seat.',
     'intend to work with the Issuer to help establish a new capital allocation strategy to purchase ETH', LUBIN),
    ('consensys', 'SBET', '2025-06-06', 'stated', 'Consensys paid for its PIPE shares in ETH, not dollars.',
     "CSI's subscription amount was $25,499,991 in ETH", LUBIN),
    ('consensys', 'SBET', '2026-10-13', 'stated', 'Consensys Software sold all 5,676,952 of its shares at $8.39 on October 8, 2026. It kept its warrants, and Consensys AG kept 975,600 shares.',
     'CSI sold all 5,676,952 shares of Common Stock held by it in a block trade at a price of $8.39 per share. CSI effected the sale to liquidate their position.', LUBIN2),
    ('highbridge', 'SBET', '2026-08-14', 'inferred', 'Highbridge was the unnamed buyer in the June 2026 deal: its warrant count is the number SharpLink sold.',
     'Includes 10,013,351 shares of Common Stock (as defined in Item 2(a)) issuable upon exercise of the Reported Warrants', HB_SBET_AUG),
    ('highbridge', 'SBET', '2026-11-16', 'inferred', 'By September 30 it held most of its position as warrants: 997,415 shares and 10,013,351 warrants.',
     'Includes 10,013,351 shares of Common Stock (as defined in Item 2(a)) issuable upon exercise of warrants', HB_SBET_NOV),
    ('highbridge', 'HSDT', '2026-11-16', 'inferred', 'Highbridge was the buyer in the September 2026 deal: its share and warrant counts equal the deal size.',
     'Includes 4,369,356 shares of Class A Common Stock (as defined in Item 2(a)) issuable upon the exercise of the Reported Warrants', f'{H}/000091957426007923/primary_doc.xml'),
    ('multicoin', 'FWDI', '2026-04-08', 'stated', 'Multicoin sold 6,164,324 PIPE shares back to Forward at $4.44. The PIPE price was $18.50.',
     'Amount of Securities Sold: 6,164,324 Price Per Share: $4.44', MC),
    ('multicoin', 'FWDI', '2025-09-18', 'stated', 'As lead investor it named a director, who became chairman.',
     'MCMF LP nominated Mr. Samani as its initial Investor Designee', f'{F}/000110465925091229/primary_doc.xml'),
    ('jump', 'FWDI', '2025-09-18', 'stated', 'For investment purposes.',
     'The Reporting Persons purchased the Common Stock and Lead Investor Warrant for investment purposes', f'{F}/000208670125000004/primary_doc.xml'),
    ('galaxy', 'FWDI', '2025-09-18', 'stated', 'For investment purposes.',
     'The Reporting Persons acquired the securities described in this Schedule 13D for investment purposes', f'{F}/000119312525207730/primary_doc.xml'),
    ('galaxy', 'FWDI', '2025-09-10', 'stated', 'Galaxy also manages Forward’s assets for a fee.',
     'the Company appointed the Asset Manager to provide discretionary investment management services', FWDI_CLOSE),
    ('galaxy', 'SBET', '2025-05-30', 'stated', 'Galaxy also managed SharpLink’s ETH for 0.25% to 1.25% a year.',
     'ranging from 0.25% to 1.25% per annum of each Asset Manager’s Account Assets under management', SBET_PIPE),
    ('parafi', 'SBET', '2025-05-30', 'stated', 'ParaFi also managed SharpLink’s ETH on the same fee terms.',
     'with each of Galaxy Digital Capital Management LP and ParaFi Capital LP (the “Asset Managers”)', SBET_PIPE),
    ('galaxy', 'SBET', '2026-05-31', 'stated', 'That contract ended on May 31, 2026, by mutual agreement.',
     'The Galaxy Asset Management Agreement terminated effective May 31, 2026', f'{S}/000149315226050483/form10-q.htm'),
    ('parafi', 'SBET', '2026-05-31', 'stated', 'That contract ended on May 31, 2026, by mutual agreement.',
     'Pursuant to the Termination Agreements, the Asset Management Agreements terminated effective May 31, 2026', f'{S}/000149315226050483/form10-q.htm'),
    ('pantera', 'HSDT', '2025-09-25', 'stated', 'No reason given. It says the PIPE money was for the company to buy SOL and for general purposes.',
     'intended to be used by the Issuer to purchase SOL, the native cryptocurrency of the Solana blockchain', f'{H}/000110465925093466/primary_doc.xml'),
    ('pantera', 'HSDT', '2025-09-15', 'stated', 'Pantera is also a paid strategic advisor to Solana Company.',
     'with Pantera Capital and Summer (the “Advisors”)', f'{H}/000110465926037194/hsdt-20251231x10k.htm'),
    ('fusion-summer', 'HSDT', '2025-10-02', 'stated', 'For investment purposes. Its owner became executive chairman with the deal.',
     'The Reporting Persons acquired the securities of the Issuer for investment purposes', f'{H}/000110465925095926/primary_doc.xml'),
    ('hivemind', 'UPXI', '2026-01-09', 'stated', 'It swapped 265,500 locked SOL for a convertible note of about $36 million.',
     'in exchange for the transfer and contribution of 265,500 units of Solana (SOL) in the form of locked SOL', f'{U}/000147793226000207/upxi_8k.htm'),
]


def plain(url):
    """The document's visible text (XML forms keep their raw markup too), whitespace collapsed."""
    raw = fetch(url)
    t = re.sub(r'(?is)<(script|style|ix:header)\b.*?</\1>', ' ', raw)
    t = html.unescape(re.sub(r'<[^>]+>', ' ', t))
    return squash(t) + (' ' + squash(raw) if url.endswith('.xml') else '')


def squash(s):
    return re.sub(r'[\s\u200b\ufeff]+', '', s).replace('\u2019', "'").replace('\u201c', '"').replace('\u201d', '"')


def has_value(value, quote):
    """True when the number is in the quote as written there: 6000000000 as 6,000,000,000, $6.0 billion or $6 billion."""
    nums = re.findall(r'(\d[\d,]*(?:\.\d+)?)\s*(million|billion)?', quote)
    scale = {'million': 10 ** 6, 'billion': 10 ** 9, '': 1}
    return any(abs(float(n.replace(',', '')) * scale[s] - value) < 1e-6 * max(1, abs(value)) for n, s in nums)


def verify():
    """Raise on the first quote that is not in its filing, or value that is not in its quote; return the counts."""
    docs, bad, n = {}, [], 0

    def check(where, quote, url):
        nonlocal n
        n += 1
        if url not in docs:
            docs[url] = plain(url)
        if squash(quote) not in docs[url]:
            bad.append(f'{where}: quote not in {url}: {quote[:90]!r}')

    for did, firm, date, kind, title, url, facts in DEALS:
        for field, value, quote, *src in facts:
            if field not in FIELDS:
                bad.append(f'{did}: unknown field {field}')
            check(f'{did}.{field}', quote, src[0] if src else url)
            if FIELDS.get(field) not in ('name', 'text') and not has_value(value, quote):
                bad.append(f'{did}.{field}: {value} is not in its quote: {quote[:90]!r}')
    for slug, firm, date, basis, statement, quote, url in REASONS:
        check(f'{slug}/{firm}', quote, url)
        if basis not in ('stated', 'inferred'):
            bad.append(f'{slug}/{firm}: basis {basis}')
    resale = {s['firm']: s['url'] for s in RESALE}
    for name, (slug, quote, firm) in BASIS.items():
        check(f'family {name}', quote, resale[firm])
        if group_of(name) != slug:
            bad.append(f'family {name}: grouped as {group_of(name)}, not {slug}')
    if bad:
        raise ValueError(f'{len(bad)} deal facts failed:\n  ' + '\n  '.join(bad))
    return n, len(docs)


def main():
    n, docs = verify()
    print(f'{n} quotes found word for word in {docs} filings')
    write('deals.csv', [dict(deal=d, firm=f, date=dt, kind=k, title=t, filing_url=u) for d, f, dt, k, t, u, _ in DEALS],
          ['deal', 'firm', 'date', 'kind', 'title', 'filing_url'])
    write('terms.csv', [dict(deal=d, field=x[0], value=x[1], unit=FIELDS[x[0]], quote=x[2], filing_url=x[3] if len(x) > 3 else u)
                        for d, _, _, _, _, u, facts in DEALS for x in facts],
          ['deal', 'field', 'value', 'unit', 'quote', 'filing_url'])
    write('reasons.csv', [dict(zip(('investor', 'firm', 'date', 'basis', 'statement', 'quote', 'filing_url'), r)) for r in REASONS],
          ['investor', 'firm', 'date', 'basis', 'statement', 'quote', 'filing_url'])
    return 0


if __name__ == '__main__':
    sys.exit(main())

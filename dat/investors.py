"""Investor families: which filed names belong to one investor, and what kind of investor it is.

Filings name legal vehicles ("Pantera Blockchain Fund LP", "JAK Opportunities XIX LLC"). GROUPS maps them to one investor.
Most matches are by name. Where the name does not show the owner, BASIS quotes the footnote that does. The kind is this
project's own label (a judgment), not a filed fact. A name that matches nothing stays on its own, ungrouped.
"""
import re

CRYPTO, HEDGE, ASSET, TRADING, BANK, INSIDER, COMPANY, PENSION = (
    'Crypto fund', 'Hedge fund', 'Asset manager', 'Trading firm', 'Investment bank', 'Insider or sponsor',
    'Crypto company', 'Pension fund')
GROUPS = [  # (slug, name, kind, pattern on the filed name)
    ('pantera', 'Pantera Capital', CRYPTO, r'\bpantera\b'),
    ('arrington', 'Arrington Capital', CRYPTO, r'\barrington\b'),
    ('parafi', 'ParaFi Capital', CRYPTO, r'\bparafi\b'),
    ('electric-capital', 'Electric Capital', CRYPTO, r'^electric capital'),
    ('multicoin', 'Multicoin Capital', CRYPTO, r'\bmulticoin\b'),
    ('republic-digital', 'Republic Digital', CRYPTO, r'^republic digital'),
    ('coinfund', 'CoinFund', CRYPTO, r'^coinfund'),
    ('hivemind', 'Hivemind Capital', CRYPTO, r'^hivemind'),
    ('hypersphere', 'Hypersphere', CRYPTO, r'^hypersphere'),
    ('borderless', 'Borderless Capital', CRYPTO, r'^borderless'),
    ('polychain', 'Polychain Capital', CRYPTO, r'^polychain'),
    ('dcg', 'Digital Currency Group', CRYPTO, r'^dcg international'),
    ('fifth-lane', 'Fifth Lane Capital', CRYPTO, r'^fifth lane'),
    ('ethereal', 'Ethereal Ventures', CRYPTO, r'^ethereal ventures'),
    ('finality', 'Finality', CRYPTO, r'^finality liquid'),
    ('white-star', 'WSC (Sep Alavi, director)', CRYPTO, r'^wsc\b'),
    ('stratos', 'Stratos', CRYPTO, r'^stratos (digital|liquid|venture)'),
    ('galaxy', 'Galaxy Digital', COMPANY, r'^galaxy (digital|group)'),
    ('jump', 'Jump Crypto', TRADING, r'^(j digital 6|jump (trading|crypto|financial))'),
    ('gsr', 'GSR', TRADING, r'^gsr (growth|strategies|usa)'),
    ('payward', 'Payward (Kraken)', COMPANY, r'^payward'),
    ('consensys', 'Consensys and Joseph Lubin', INSIDER, r'^consensys|\blubin\b|^permanent highest power'),
    ('mozayyx', 'MOZAYYX', INSIDER, r'^mozayyx'),
    ('founders-fund', 'Founders Fund', CRYPTO, r'^(ff (consumer|upper)|the founders fund)|^peter\s+thiel'),
    ('ark', 'ARK Investment Management', ASSET, r'^ark investment'),
    ('fidelity', 'Fidelity (FMR)', ASSET, r'^fmr\b|^abigail p'),
    ('blackrock', 'BlackRock', ASSET, r'^blackrock'),
    ('vanguard', 'Vanguard', ASSET, r'^(the )?vanguard'),
    ('state-street', 'State Street', ASSET, r'^state street'),
    ('capital-group', 'Capital International', ASSET, r'^capital (international|research|world)'),
    ('vaneck', 'VanEck', ASSET, r'^van\s?eck'),
    ('bitwise', 'Bitwise', ASSET, r'^bitwise'),
    ('hoopp', 'Healthcare of Ontario Pension Plan', PENSION, r'^healthcare of ontario'),
    ('highbridge', 'Highbridge Capital', HEDGE, r'^highbridge'),
    ('hudson-bay', 'Hudson Bay Capital', HEDGE, r'^hudson bay|^tech opportunities llc'),
    ('anson', 'Anson Funds', HEDGE, r'\banson (east|investments|north|opportunities|funds|management|advisors)|affiliated with anson$'),
    ('alyeska', 'Alyeska Investment Group', HEDGE, r'^alyeska'),
    ('polar', 'Polar Asset Management', HEDGE, r'^polar (multi|asset)'),
    ('ayrton', 'Ayrton Capital (Alto)', HEDGE, r'^alto opportunity|^ayrton'),
    ('atw', 'ATW Partners', HEDGE, r'^atw (master|partners)|^jak opportunities'),
    ('yorkville', 'Yorkville Advisors', HEDGE, r'^ya ii|^yorkville'),
    ('aristeia', 'Aristeia Capital', HEDGE, r'^aristeia|^blue peak limited|^asig international'),
    ('monashee', 'Monashee Investment Management', HEDGE, r'^monashee|^bemap|^blackstone csp|^mission pure alpha'),
    ('moore', 'Moore Capital', HEDGE, r'^mmf lt|^moore capital'),
    ('weiss', 'Weiss Asset Management', HEDGE, r'\bweiss asset'),
    ('lmr', 'LMR Partners', HEDGE, r'^lmr\b'),
    ('graham', 'Graham Capital', HEDGE, r'\bgraham (capital|credit|macro)'),
    ('harraden', 'Harraden Circle', HEDGE, r'\bharraden'),
    ('jain', 'Jain Global', HEDGE, r'^jain global'),
    ('mmcap', 'MM Asset Management (MMCAP)', HEDGE, r'^mmcap|^mm asset'),
    ('brevan', 'Brevan Howard Digital', HEDGE, r'^bh d(igital|k)|^brevan howard'),
    ('graticule', 'Graticule Asia Macro', HEDGE, r'^gama (en|dat)|^graticule'),
    ('steadfast', 'Steadfast Capital', HEDGE, r'\bsteadfast\b'),
    ('ghisallo', 'Ghisallo Capital', HEDGE, r'^ghisallo'),
    ('funicular', 'Funicular Funds', HEDGE, r'^funicular'),
    ('millennium', 'Millennium Management', HEDGE, r'\bmillennium management'),
    ('point72', 'Point72', HEDGE, r'^point72'),
    ('citadel', 'Citadel and Citadel Securities', HEDGE, r'^citadel|^kenneth griffin'),
    ('d-e-shaw', 'D. E. Shaw', HEDGE, r'^d\.? ?e\.? shaw'),
    ('context', 'Context Capital', HEDGE, r'^context (capital|partners)'),
    ('mw', 'Marshall Wace', HEDGE, r'^marshall wace'),
    ('verition', 'Verition', HEDGE, r'^verition'),
    ('sculptor', 'Sculptor Capital', HEDGE, r'^sculptor'),
    ('wolverine', 'Wolverine', HEDGE, r'^wolverine'),
    ('empery', 'Empery Asset Management', HEDGE, r'\bempery asset'),
    ('l1', 'L1 Capital', HEDGE, r'^l1 capital'),
    ('great-point', 'Great Point Capital', HEDGE, r'^great point capital'),
    ('jane-street', 'Jane Street', TRADING, r'^jane street'),
    ('susquehanna', 'Susquehanna', TRADING, r'^(susquehanna|g1 execution|sig brokerage|capital ventures int)'),
    ('agp', 'A.G.P./Alliance Global Partners', BANK, r'^a\.g\.p\.|^alliance global partners'),
    ('thinkequity', 'ThinkEquity', BANK, r'^thinkequity'),
    ('cantor', 'Cantor Fitzgerald', BANK, r'^cantor (ep|fitzgerald)'),
    ('goldman', 'Goldman Sachs', BANK, r'^goldman sachs'),
    ('morgan-stanley', 'Morgan Stanley', BANK, r'^morgan stanley'),
    ('jpmorgan', 'JPMorgan', BANK, r'^jpmorgan'),
    ('fusion-summer', 'Fusion Summer and Summer Wisdom (Chee Choon Wee)', INSIDER, r'^(fusion summer|summer wisdom)|\bchoon wee\b'),
    ('solana-rocket', 'Solana Rocket Holdings', INSIDER, r'^solana rocket|^chung wai shing'),
    ('tether', 'Tether and Bitfinex', INSIDER, r'^tether|^ifinex'),
    ('ramaswamy', 'Vivek Ramaswamy', INSIDER, r'ramaswamy|^virtuous industries'),
]
BASIS = {  # merges the name alone does not show; each phrase is in the cited prospectus (dat/deals.py checks it)
    'JAK Opportunities XVIII LLC': ('atw', 'JAK Opportunities XVIII LLC is wholly-owned by ATW Master Fund V L.P.', 'SBET'),
    'JAK Opportunities XIX LLC': ('atw', 'is a wholly owned subsidiary of ATW Master Fund V L.P.', 'BMNR'),
    'Tech Opportunities LLC': ('hudson-bay', 'Hudson Bay Capital Management LP, the investment manager of Tech Opportunities LLC', 'ASST'),
    'MMF LT, LLC': ('moore', 'The address of MMF LT, LLC, Moore Capital Management, LP and Mr. Bacon', 'ASST'),
    'Blue Peak Limited': ('aristeia', 'Blue Peak Limited is controlled by Aristeia Capital, L.L.C.', 'FWDI'),
    'ASIG International Limited': ('aristeia', 'The address of ASIG International Limited is Aristeia Capital, L.L.C.', 'HSDT'),
    'Blackstone CSP-MST FMAP Fund': ('monashee', 'Monashee Investment Management LLC. Blackstone CSP-MST FMAP Fund is located at', 'FWDI'),
    'BEMAP Master Fund LTD': ('monashee', 'Monashee Investment Management LLC. BEMAP Master Fund LTD is located at', 'FWDI'),
    'GAMA EN SPV LLC': ('graticule', 'GAMA EN SPV, LLC is c/o Graticule Asia Macro Advisors LLC', 'BMNR'),
    'Alto Opportunity Master Fund, SPC – Segregated Master Portfolio B':
        ('ayrton', 'Ayrton Capital LLC, the investment manager to Alto Opportunity Master Fund, SPC', 'HSDT'),
}
_RX = [(slug, re.compile(rx, re.I)) for slug, _, _, rx in GROUPS]
NAME = {slug: name for slug, name, _, _ in GROUPS}
KIND = {slug: kind for slug, _, kind, _ in GROUPS}


def group_of(name):
    """The investor slug for a filed name, or None."""
    name = re.sub(r'\s+', ' ', name).strip()
    return next((slug for slug, rx in _RX if rx.search(name)), None)

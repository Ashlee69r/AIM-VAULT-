# AIM VAULT — Music IP Catalogue Valuation Guide (AUD)
Version: 1.4.0 | Currency Baseline: Australian Dollar (AUD) | Jurisdiction Context: APRA AMCOS & PPCA

## 1. Overview
AIM VAULT values individual tracks or entire catalogues in Australian Dollars (AUD) by combining:
1. **Empirical Market Multiples** applied separately to Master Net Royalty (MNR) and Net Publisher's Share (NPS).
2. **10-Year Discounted Cash Flow (DCF)** with a mathematically guarded Gordon Growth Terminal Value.
3. **Forensic Provenance Risk Adjustments** tied directly to live cryptographic and audio-forensic vault state.

## 2. Empirical Channel-Weighted Revenue Allocation
Rather than assuming a static split, AIM VAULT derives Master vs. Publishing pools directly from recorded `moneyEvents` (falling back to 55% Master / 45% Publishing only when a track has zero revenue history):

| Revenue Channel | Master Pool Weight | Publishing Pool Weight | Australian Collection Context |
|---|---|---|---|
| `STREAMING` | 100% | 0% | Sound recording DSP royalties (Spotify, Apple Music, YouTube Music) |
| `YOUTUBE_CONTENT_ID` | 100% | 0% | Monetized master claims |
| `DIRECT_SALE` | 100% | 0% | Direct master downloads & physical sales |
| `MECHANICAL` | 0% | 100% | APRA AMCOS mechanical & digital reproduction royalties |
| `SYNC_LICENSING` | 50% | 50% | Commercial sync master fee + composition sync fee |

## 3. Valuation Formulas (AUD)
### Currency Normalization
```
FX_EUR_TO_AUD = 1.66  (configurable in Valuation Studio; supports AUD, USD, EUR, GBP)
Annualized_AUD = Historical_Annualized_EUR * FX_Rate
```

### Market Multiple Valuation
```
Master IP Value (AUD)     = Annual_Master_Net_AUD     * Master_Multiple     (default 14.5x, typical 10x–18x)
Publishing IP Value (AUD) = Annual_Publishing_Net_AUD * Publishing_Multiple (default 16.0x, typical 12x–20x)
Gross Multiple Value      = Master IP Value + Publishing IP Value
```

### 10-Year DCF & Gordon Growth Convergence Guard
```
Terminal Growth Rate: g = 2.5% (0.025)
Discount Rate Guard:  r = max(g + 0.01, userDiscountRate / 100)   # Prevents division by zero / negative denominator
PV(Years 1..10)     = sum_{t=1}^{10} [ CF_t / (1 + r)^t ]
Terminal Value      = CF_10 * (1 + g) / (r - g)
PV(Terminal Value)  = Terminal Value / (1 + r)^10
DCF Enterprise Val  = PV(Years 1..10) + PV(Terminal Value)
```

## 4. Forensic Provenance Risk Adjustment Matrix
Every valuation audit inspects live evidence attached to the track(s) and applies transparent adjustments:

| Condition Detected in Vault | Adjustment | Rationale |
|---|---|---|
| **Conflicting AI Detector Evidence** (`CONFLICTING_EVIDENCE`) | **−15%** | Discordant AI scores (e.g., ACRCloud vs. Cyanite) create copyrightability & sync-clearance clouds. |
| **Multitrack Stem Hash Tamper Alert** (`HASH_MISMATCH`) | **−12%** | One or more sealed multitrack stems failed SHA-256 integrity verification against canonical bytes. |
| **Missing Physical Storage Node** (`MISSING_FROM_STORAGE`) | **−10%** | Loss of original lossless master asset increases delivery & remastering liability. |
| **Verified Custody & Certification** (`CERTIFIED` / `EVIDENCE_VERIFIED`) | **+12%** | Unbroken SHA-256 chain of custody, 100% validated splits, and signed provenance certificates command buyer premiums. |

```
Risk_Adjusted_Value (AUD) = Gross_Value * (1 + Net_Risk_Adjustment_Fraction)
```

## 5. APRA AMCOS & PPCA Australian Due-Diligence Checklist
- **APRA AMCOS (Publishing)**: Confirm ISWC registration, writer/publisher split sum = 100%, and mechanical/performance collection history.
- **PPCA (Sound Recording)**: Confirm ISRC codes, Australian/reciprocal territory eligibility, and broadcast/public performance registrations.
- **Cryptographic Signing**: Every generated AUD Valuation Certificate embeds a 64-character SHA-256 signature and can be attached directly to the Evidence Vault as an immutable valuation record.

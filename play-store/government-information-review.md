# MalikSe 3.2.0 · Google Play review · 16 December 2026

The rejection identifies the en-US full description. The text quoted by Google differs from the local store-listing.md. Editing a repository file or uploading an AAB alone will leave the Play listing unchanged.

## Findings and changes

| Area | Finding in the previous release | Changes prepared for review |
| --- | --- | --- |
| Store listing | The description promised government MVR comparisons and named land record checks. Only the private website was linked. | Both full descriptions open with the private status disclaimer and link to the official sources. Copy the applicable versions into Play Console. |
| Insights | The calculator uses a price entered by the user. The guide referenced official rates and a fixed certificate period. | The calculator now explains its inputs. Unsupported MVR comparisons and certificate timing claims were removed. |
| Source links | The BhumiJankari host failed TLS checks during review. | Registration links now use https://enibandhan.bihar.gov.in/ for registration services, certified copies and encumbrance certificates. All four official destinations responded successfully during testing. Check them again on a phone before submission. |
| Visibility | The collapsed disclosure hid the sources. | The short disclaimer and source links remain visible while longer details are collapsed. Guests can reach sources through the home screen. |
| Review and contact | Document checks are conditional. Offers go to the assigned team. | The descriptions explain staff review, how to contact the team and what the badge means. The review workspace identifies seller-supplied land details. |
| Maps | Administrative boundary data and seller-provided locations have different origins. | Survey of India attribution is retained. The copy explains that seller pins and outlines do not establish legal boundaries. |

## Submission

Check the Government apps declaration under App content for accurate private status. Review the actual Play listing, screenshots and translations. Save the corrected metadata and send changes for review in Publishing overview. A change to embedded app links in build 8 requires a new build with a higher unused code. The listing correction itself does not change the binary.

This was a source and metadata review against the supplied rejection. The implementation keeps direct source links visible when the longer disclosure is collapsed. The public website insights feed returned older valuation guidance at revision 1. The updated website substitutes buyer tips for those notes on read. No production data was edited. This review did not inspect the signed bundle on a device, private Play Console settings or production screenshots.

## Google references

- [Requirements for apps that communicate government information](https://support.google.com/googleplay/android-developer/answer/9514050?hl=en)
- [Misleading Claims](https://support.google.com/googleplay/android-developer/answer/9888077#misleading-claims)

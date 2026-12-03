/** How an agreement's text looks (staff preview, candidate page, print): numbered sections I, II, III … with a, b, c inside. */
export const AGREEMENT_CSS = `
.gbt-agreement { font-family: Georgia, 'Times New Roman', serif; color: #111827; font-size: 15px; line-height: 1.6; }
.gbt-agreement h1 { font-size: 22px; font-weight: 700; text-align: center; margin: 0 0 14px; letter-spacing: .02em; }
.gbt-agreement h2 { font-size: 16px; font-weight: 700; text-align: center; margin: 18px 0 8px; }
.gbt-agreement h3, .gbt-agreement h4 { font-size: 15px; font-weight: 700; margin: 14px 0 6px; }
.gbt-agreement p { margin: 0 0 10px; }
.gbt-agreement ol { list-style: upper-roman; padding-left: 28px; margin: 8px 0 12px; }
.gbt-agreement ol ol { list-style: lower-alpha; }
.gbt-agreement ol ol ol { list-style: lower-roman; }
.gbt-agreement ul { list-style: disc; padding-left: 26px; margin: 6px 0 10px; }
.gbt-agreement li { margin: 4px 0; }
.gbt-agreement li > p { margin-top: 6px; }
`;

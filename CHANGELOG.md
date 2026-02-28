# Changelog

## 1.0.0 (2026-02-28)

- Initial release
- Intercept copy events in Markdown preview to extract LaTeX source
- Support inline math (`$...$`) and block math (`$$...$$`)
- Multiple fallback strategies for LaTeX annotation detection (querySelector, attribute scan, TreeWalker)
- Handle various KaTeX DOM structures (`.math-inline`, `.math-block`, `.katex`, `.katex-display`)

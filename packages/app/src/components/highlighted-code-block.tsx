import React, { useCallback, useMemo, useState } from "react";
import { View, Text, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import type { HighlightToken } from "@getpaseo/highlight/themes";
import {
  BlockCopyButton,
  blockCopyGlyphInset,
  blockCopyRoom,
} from "@/components/markdown/block-copy-button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { StyleSheet } from "react-native-unistyles";
import TextWrap from "lucide-react-native/icons/text-wrap";
import { DensityIcon } from "@/components/ui/density-icon";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { isWeb } from "@/constants/platform";
import { useRevealsWithoutHover } from "@/hooks/hover-reveal";
import { SPACING } from "@/styles/theme";
import { syntaxTokenStyleFor } from "@/styles/syntax-token-styles";
import { CODE_SURFACE_DATASET } from "@/styles/code-surface";
import { type KeyedLine, useKeyedHighlightedLines } from "@/utils/highlight-cache";
import {
  markdownCopyCodeBlockDataSet,
  markdownCopyDataSet,
  TRAILING_CODE_LINE_BREAKS,
} from "@/assistant-selection-copy/markup";

interface HighlightedCodeBlockProps {
  code: string;
  language: string | null | undefined;
  inheritedStyles: TextStyle;
  textStyle: TextStyle;
  toolbar?: boolean;
}

// Fence info strings ("```ts", "```typescript", "```ts {1,3}") map to the
// extension-based parser table in @getpaseo/highlight. Aliases here only
// cover names that don't already match an extension key in parsers.ts.
const LANGUAGE_ALIASES: Record<string, string> = {
  typescript: "ts",
  javascript: "js",
  python: "py",
  rust: "rs",
  golang: "go",
  "c++": "cpp",
  csharp: "cs",
  "c#": "cs",
  objc: "m",
  "objective-c": "m",
  markdown: "md",
  elixir: "ex",
  terraform: "tf",
  shell: "sh",
  ruby: "rb",
  kotlin: "kt",
  powershell: "ps1",
  pwsh: "ps1",
  protobuf: "proto",
  perl: "pl",
  latex: "tex",
  stex: "tex",
};

export function fenceLanguageToExtension(info: string | null | undefined): string | null {
  if (!info) return null;
  const first = info.trim().split(/\s+/)[0]?.toLowerCase();
  if (!first) return null;
  const normalized = first.replace(/^\./, "");
  return Object.hasOwn(LANGUAGE_ALIASES, normalized) ? LANGUAGE_ALIASES[normalized] : normalized;
}

const languageNames: Record<string, string> = {
  ts: "TypeScript",
  js: "JavaScript",
  tsx: "TSX",
  jsx: "JSX",
  py: "Python",
  cs: "C#",
  cpp: "C++",
  rs: "Rust",
  sh: "Shell",
  bash: "Bash",
  ps1: "PowerShell",
  go: "Go",
  css: "CSS",
  json: "JSON",
  yaml: "YAML",
  html: "HTML",
  sql: "SQL",
  md: "Markdown",
  rb: "Ruby",
  kt: "Kotlin",
  swift: "Swift",
  java: "Java",
  c: "C",
};

export function fenceLanguageName(info: string | null | undefined): string {
  const extension = fenceLanguageToExtension(info);
  if (extension && Object.hasOwn(languageNames, extension)) return languageNames[extension];
  return info?.trim().split(/\s+/)[0] || "Text";
}

function stripTerminalFenceNewline(code: string): string {
  return code.endsWith("\n") ? code.slice(0, -1) : code;
}

export const HighlightedCodeBlock = React.memo(function HighlightedCodeBlock({
  code,
  language,
  inheritedStyles,
  textStyle,
  toolbar = false,
}: HighlightedCodeBlockProps) {
  const compact = useIsCompactFormFactor();
  // Box styles (bg / padding / border / radius / margin) go on the wrapper View
  // so the absolute copy button positions relative to the visible code area,
  // not to a parent that includes the Text's own marginVertical.
  const { containerStyle, innerTextStyle } = useMemo(
    () => splitFenceStyle(inheritedStyles, textStyle, compact),
    [inheritedStyles, textStyle, compact],
  );
  const renderedCode = useMemo(() => stripTerminalFenceNewline(code), [code]);
  const copyDataSet = useMemo(
    () => ({ ...CODE_SURFACE_DATASET, ...markdownCopyCodeBlockDataSet(language) }),
    [language],
  );

  const extension = fenceLanguageToExtension(language);
  const keyedLines = useKeyedHighlightedLines(renderedCode, extension);

  const { t } = useTranslation();
  const revealsWithoutHover = useRevealsWithoutHover();
  const [isHovered, setIsHovered] = useState(false);
  const handlePointerEnter = useCallback(() => setIsHovered(true), []);
  const handlePointerLeave = useCallback(() => setIsHovered(false), []);
  const controlsVisible = isHovered || revealsWithoutHover;
  const [wrap, setWrap] = useState(true);
  const toggleWrap = useCallback(() => setWrap((current) => !current), []);
  // Copy the code without its trailing blank lines. A fence body ends in a newline,
  // and ends in more than one when the author left a blank line before the closing
  // fence; pasting any of them into a terminal runs the last line.
  const copyCode = useCallback(async () => {
    const content = code.replace(TRAILING_CODE_LINE_BREAKS, "");
    if (!content) return false;
    return Clipboard.setStringAsync(content);
  }, [code]);

  if (toolbar) {
    return (
      <View style={[containerStyle, styles.frame]} testID="chat-code-block">
        <FenceHeader language={language} wrap={wrap} toggleWrap={toggleWrap} copy={copyCode} />
        <View
          style={[styles.body, !wrap && WEB_SCROLL]}
          dataSet={copyDataSet}
          testID="chat-code-body"
        >
          <Text style={[innerTextStyle, !wrap && WEB_UNWRAPPED]} dataSet={markdownCopyDataSet.code}>
            {keyedLines ? renderCodeSegments(keyedLines) : renderedCode}
          </Text>
        </View>
      </View>
    );
  }
  return (
    <View
      style={containerStyle}
      dataSet={copyDataSet}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      {keyedLines ? (
        <Text style={innerTextStyle} dataSet={markdownCopyDataSet.code}>
          {renderCodeSegments(keyedLines)}
        </Text>
      ) : (
        <Text style={innerTextStyle} dataSet={markdownCopyDataSet.code}>
          {renderedCode}
        </Text>
      )}
      <BlockCopyButton
        onCopy={copyCode}
        visible={controlsVisible}
        label={t("message.actions.copyCode")}
      />
    </View>
  );
});

interface FenceHeaderProps {
  language: HighlightedCodeBlockProps["language"];
  wrap: boolean;
  toggleWrap: () => void;
  copy: () => Promise<boolean>;
}

const FenceHeader = React.memo(function FenceHeader({
  language,
  wrap,
  toggleWrap,
  copy,
}: FenceHeaderProps) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const wrapLabel = wrap
    ? t("workspace.git.diff.scrollLongLines")
    : t("workspace.git.diff.wrapLongLines");
  return (
    <View style={styles.toolbar} dataSet={markdownCopyDataSet.ignore}>
      <Text style={styles.language} numberOfLines={1} selectable={false}>
        {fenceLanguageName(language)}
      </Text>
      <ToolbarButton
        label={wrapLabel}
        compact={compact}
        onPress={toggleWrap}
        testID="chat-code-wrap"
      >
        <DensityIcon icon={TextWrap} size="sm" color={wrap ? "foreground" : "foregroundMuted"} />
      </ToolbarButton>
      <BlockCopyButton onCopy={copy} visible inline label={t("message.actions.copyCode")} />
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  frame: {
    overflow: "hidden",
    borderColor: theme.colors.border,
    borderWidth: 1,
    minWidth: 0,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingLeft: theme.spacing[3],
    paddingRight: theme.spacing[1.5],
    paddingVertical: theme.spacing[0.5],
    borderBottomColor: theme.colors.border,
    borderBottomWidth: 1,
    backgroundColor: theme.colors.surface1,
  },
  language: {
    flex: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  body: { padding: theme.spacing[3], minWidth: 0 },
}));

const WEB_SCROLL = { overflowX: "auto" } as ViewStyle;
const WEB_UNWRAPPED = { whiteSpace: "pre", minWidth: "max-content" } as unknown as TextStyle;

function renderCodeSegments(keyedLines: KeyedLine[]): React.ReactNode[] {
  const segments: React.ReactNode[] = [];
  for (let lineIndex = 0; lineIndex < keyedLines.length; lineIndex += 1) {
    const line = keyedLines[lineIndex];
    if (lineIndex > 0) {
      segments.push(<CodeTextSpan key={`${line.key}-newline`} text={"\n"} />);
    }
    for (const { key, token } of line.tokens) {
      segments.push(<TokenSpan key={`${line.key}-${key}`} token={token} />);
    }
  }
  return segments;
}

interface TokenSpanProps {
  token: HighlightToken;
}

const TokenSpan = React.memo(function TokenSpan({ token }: TokenSpanProps) {
  return (
    <Text style={token.style ? syntaxTokenStyleFor(token.style) : undefined}>{token.text}</Text>
  );
});

interface CodeTextSpanProps {
  text: string;
}

const CodeTextSpan = React.memo(function CodeTextSpan({ text }: CodeTextSpanProps) {
  return <Text>{text}</Text>;
});

interface SplitStyles {
  containerStyle: StyleProp<ViewStyle>;
  innerTextStyle: StyleProp<TextStyle>;
}

const CONTAINER_BASE: ViewStyle = { position: "relative" };
const COPY_GLYPH_INSET = blockCopyGlyphInset({ spacing: SPACING });
const WEB_SELECTABLE: TextStyle = isWeb ? ({ userSelect: "text" } as TextStyle) : {};

function splitFenceStyle(
  inheritedStyles: TextStyle,
  textStyle: TextStyle,
  compact: boolean,
): SplitStyles {
  const { fontFamily, fontSize, color, ...box } = textStyle;
  const textOnly: TextStyle = { ...WEB_SELECTABLE };
  if (fontFamily !== undefined) textOnly.fontFamily = fontFamily;
  if (fontSize !== undefined) textOnly.fontSize = fontSize;
  const effectiveFontSize = fontSize ?? inheritedStyles.fontSize;
  if (effectiveFontSize !== undefined) textOnly.lineHeight = Math.round(effectiveFontSize * 1.55);
  if (color !== undefined) textOnly.color = color;
  return {
    containerStyle: [box as ViewStyle, CONTAINER_BASE, blockCopyRoom(compact, COPY_GLYPH_INSET)],
    innerTextStyle: [inheritedStyles, textOnly],
  };
}

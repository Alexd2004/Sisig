import React, { useMemo, useState } from 'react';
import {
  Image,
  ImageLoadEventData,
  NativeSyntheticEvent,
  StyleSheet,
  Text as RNText,
  View,
} from 'react-native';
import { Heading } from '../components/Heading';
import { Divider } from '../components/Divider';
import { Text } from '../Text';
import { AppColors, useAppColors, useThemedStyles } from '../theme/hooks';
import { brandFonts } from '../theme/brand';
import { ActionableLink, classifyLink, isAllowedImageSource } from './links';
import { MdBlock, MdInline, parseMarkdown } from './markdown';

export interface CmsContentProps {
  /** CMS Markdown (a DATA-10 *_md column). Never interpreted as HTML. */
  markdown: string;
  /** Called when the reader presses an actionable link (sisig:// or http(s)). */
  onLinkPress: (link: ActionableLink) => void;
  /**
   * Whether the app can open an internal sisig:// link. Links it cannot open render as
   * plain text instead of a link that does nothing. Defaults to allowing every internal link.
   */
  canOpenInternalLink?: (url: string) => boolean;
  testID?: string;
}

interface RenderContext {
  colors: AppColors;
  styles: CmsStyles;
  onLinkPress: (link: ActionableLink) => void;
  canOpenInternalLink: (url: string) => boolean;
}

const allowAll = (): boolean => true;

/**
 * Renders CMS Markdown with the app's typography and semantic colours (MORE-06).
 *
 * - Only the subset in markdown.ts is understood; HTML and anything else is literal text.
 * - Links go through classifyLink: sisig:// and http(s) links are pressable, everything
 *   else is plain text. The caller decides what pressing does (see AppCmsContent in
 *   apps/mobile).
 * - Images load only from https URLs; others are dropped. Uses React Native's Image until
 *   AppImage (THEME-05, PR #29) lands.
 * - All text uses `fontScale="reading"`, so it follows the OS font size up to 200%, and
 *   no block has a fixed height or line limit, so scaled text wraps instead of clipping.
 *   Put it in a ScrollView (or Screen with scroll); it does not scroll itself.
 */
export function CmsContent({
  markdown,
  onLinkPress,
  canOpenInternalLink = allowAll,
  testID,
}: CmsContentProps): JSX.Element {
  const colors = useAppColors();
  const styles = useThemedStyles(createStyles);
  // Parsing and building the tree only rerun when the content, theme or handlers change,
  // so a long legal document is not rebuilt on every parent render.
  const content = useMemo(
    () =>
      renderBlocks(parseMarkdown(markdown), { colors, styles, onLinkPress, canOpenInternalLink }),
    [markdown, colors, styles, onLinkPress, canOpenInternalLink]
  );

  return (
    <View testID={testID} style={styles.root}>
      {content}
    </View>
  );
}

function renderBlocks(blocks: MdBlock[], context: RenderContext): React.ReactNode[] {
  return blocks.map((block, index) => renderBlock(block, index, context));
}

function renderBlock(block: MdBlock, key: number, context: RenderContext): React.ReactNode {
  const { styles } = context;
  switch (block.type) {
    case 'heading':
      return (
        <Heading key={key} level={block.level} fontScale="reading" style={styles.heading}>
          {renderInlines(block.children, context)}
        </Heading>
      );
    case 'paragraph':
      return <Paragraph key={key} nodes={block.children} context={context} />;
    case 'list':
      return (
        <View key={key} style={styles.list}>
          {block.items.map((item, index) => (
            <View key={index} style={styles.listItem}>
              {block.ordered ? (
                // Numbers are read out: clauses in legal text are referred to by number.
                <Text fontScale="reading" style={styles.listMarker}>
                  {`${block.start + index}.`}
                </Text>
              ) : (
                <Text
                  fontScale="reading"
                  style={styles.listMarker}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                >
                  {'\u2022'}
                </Text>
              )}
              <View style={styles.listBody}>{renderBlocks(item, context)}</View>
            </View>
          ))}
        </View>
      );
    case 'blockquote':
      return (
        <View key={key} style={styles.quote}>
          {renderBlocks(block.children, context)}
        </View>
      );
    case 'rule':
      return <Divider key={key} style={styles.rule} />;
    case 'code':
      return (
        <View key={key} style={styles.codeBlock}>
          <Text fontScale="reading" selectable>
            {block.value}
          </Text>
        </View>
      );
  }
}

/** A paragraph. Images break it into separate rows, because they cannot sit inside text. */
function Paragraph({
  nodes,
  context,
}: {
  nodes: MdInline[];
  context: RenderContext;
}): JSX.Element | null {
  const segments: (MdInline[] | Extract<MdInline, { type: 'image' }>)[] = [];
  let run: MdInline[] = [];
  for (const node of nodes) {
    if (node.type === 'image') {
      segments.push(run, node);
      run = [];
    } else {
      run.push(node);
    }
  }
  segments.push(run);

  const parts = segments
    .map((segment, index) => {
      if (!Array.isArray(segment)) {
        return isAllowedImageSource(segment.src) ? (
          <CmsImage
            key={`${index}:${segment.src.trim()}`}
            uri={segment.src.trim()}
            alt={segment.alt}
          />
        ) : null;
      }
      const visible = trimRun(segment);
      return visible.length > 0 ? (
        <Text key={index} fontScale="reading" style={context.styles.paragraph}>
          {renderInlines(visible, context)}
        </Text>
      ) : null;
    })
    .filter((part) => part !== null);

  if (parts.length === 0) {
    return null;
  }
  return parts.length === 1 ? (parts[0] as JSX.Element) : <View>{parts}</View>;
}

/** Drops whitespace-only text and breaks at the edges of a run (left over around images). */
function trimRun(nodes: MdInline[]): MdInline[] {
  const isBlank = (node: MdInline): boolean =>
    node.type === 'break' || (node.type === 'text' && node.value.trim() === '');
  let start = 0;
  let end = nodes.length;
  while (start < end && isBlank(nodes[start])) {
    start += 1;
  }
  while (end > start && isBlank(nodes[end - 1])) {
    end -= 1;
  }
  return nodes.slice(start, end);
}

function renderInlines(nodes: MdInline[], context: RenderContext): React.ReactNode[] {
  return nodes.map((node, index) => renderInline(node, index, context));
}

// Spans are nested inside a Text from the kit, so they inherit its font, colour and
// font-scale cap; they only add their own emphasis.
function renderInline(node: MdInline, key: number, context: RenderContext): React.ReactNode {
  const { styles } = context;
  switch (node.type) {
    case 'text':
      return node.value;
    case 'break':
      return '\n';
    case 'code':
      return (
        <RNText key={key} style={styles.code}>
          {node.value}
        </RNText>
      );
    case 'strong':
      return (
        <RNText key={key} style={styles.strong}>
          {renderInlines(node.children, context)}
        </RNText>
      );
    case 'em':
      return (
        <RNText key={key} style={styles.em}>
          {renderInlines(node.children, context)}
        </RNText>
      );
    case 'image':
      // Images inside a heading or link label have no room to render: show the alt text.
      return node.alt === '' ? null : <React.Fragment key={key}>{node.alt}</React.Fragment>;
    case 'link': {
      const target = classifyLink(node.href);
      const children = renderInlines(node.children, context);
      const pressable =
        target.kind === 'external' ||
        (target.kind === 'internal' && context.canOpenInternalLink(target.url));
      if (target.kind === 'inert' || !pressable) {
        return <React.Fragment key={key}>{children}</React.Fragment>;
      }
      return (
        <RNText
          key={key}
          accessibilityRole="link"
          style={styles.link}
          onPress={() => context.onLinkPress(target)}
        >
          {children}
        </RNText>
      );
    }
  }
}

const DEFAULT_ASPECT_RATIO = 16 / 9;

/**
 * Full-width https image, sized to its own aspect ratio once loaded (16:9 until then; the
 * size comes from the load itself, so the image is downloaded once). Hidden if it fails to
 * load; decorative (hidden from screen readers) when it has no alt text.
 */
function CmsImage({ uri, alt }: { uri: string; alt: string }): JSX.Element | null {
  const styles = useThemedStyles(createStyles);
  const [aspectRatio, setAspectRatio] = useState(DEFAULT_ASPECT_RATIO);
  const [failed, setFailed] = useState(false);

  const onLoad = (event: NativeSyntheticEvent<ImageLoadEventData>): void => {
    const { width = 0, height = 0 } = event.nativeEvent?.source ?? {};
    if (width > 0 && height > 0) {
      setAspectRatio(width / height);
    }
  };

  if (failed) {
    return null;
  }
  const label = alt.trim();
  return (
    <Image
      source={{ uri }}
      resizeMode="contain"
      onLoad={onLoad}
      onError={() => setFailed(true)}
      accessible={label !== ''}
      accessibilityRole={label !== '' ? 'image' : undefined}
      accessibilityLabel={label !== '' ? label : undefined}
      accessibilityElementsHidden={label === ''}
      importantForAccessibility={label === '' ? 'no-hide-descendants' : 'yes'}
      style={[styles.image, { aspectRatio }]}
    />
  );
}

type CmsStyles = ReturnType<typeof createStyles>;

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    root: { gap: 12 },
    heading: { marginTop: 8 },
    paragraph: {},
    list: { gap: 8 },
    listItem: { flexDirection: 'row', alignItems: 'flex-start' },
    listMarker: { marginRight: 8 },
    listBody: { flex: 1, gap: 8 },
    quote: {
      gap: 12,
      borderLeftWidth: 3,
      borderLeftColor: colors.border,
      paddingLeft: 12,
    },
    rule: { marginVertical: 4 },
    codeBlock: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: 8,
      padding: 12,
    },
    code: { backgroundColor: colors.surfaceMuted },
    strong: { fontFamily: brandFonts.heading, fontWeight: '600' },
    em: { fontStyle: 'italic' },
    link: { color: colors.primary, textDecorationLine: 'underline' },
    image: { width: '100%', borderRadius: 8, backgroundColor: colors.surfaceMuted },
  });

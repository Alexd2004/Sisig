import { useCallback } from 'react';
import { router, type Href } from 'expo-router';
import { CmsContent, type ActionableLink } from '@sisig/ui';
import { canOpenInternalLink, openCmsLink } from './cms-links';

export interface AppCmsContentProps {
  /** CMS Markdown, for example CmsDocument.bodyMd or CmsFaqItem.answerMd. */
  markdown: string;
  testID?: string;
}

const cmsNavigator = {
  push: (href: string) => router.push(href as Href<string>),
};

/**
 * CmsContent wired to the app (MORE-06): sisig:// links navigate with expo-router, http(s)
 * links open in expo-web-browser, and internal links to screens the app does not have are
 * plain text. Screens (MORE-04, MORE-05, RWD-03, RWD-05) render CMS bodies with this.
 */
export function AppCmsContent({ markdown, testID }: AppCmsContentProps): JSX.Element {
  const onLinkPress = useCallback((link: ActionableLink) => {
    void openCmsLink(link, cmsNavigator);
  }, []);

  return (
    <CmsContent
      markdown={markdown}
      onLinkPress={onLinkPress}
      canOpenInternalLink={canOpenInternalLink}
      testID={testID}
    />
  );
}

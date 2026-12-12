// Metro resolves image imports to an asset reference (a number on native). Added in DSGN-07.
declare module '*.png' {
  import type { ImageSourcePropType } from 'react-native';

  const source: ImageSourcePropType;
  export default source;
}

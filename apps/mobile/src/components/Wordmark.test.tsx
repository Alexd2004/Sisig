import { readFileSync } from 'fs';
import { join } from 'path';
import { render, screen } from '@testing-library/react-native';
import wordmarkDark from '../../assets/brand/wordmark-dark.png';
import wordmarkLight from '../../assets/brand/wordmark-light.png';
import { Wordmark, WORDMARK_SIZE } from './Wordmark';

let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockScheme,
}));

describe('Wordmark', () => {
  afterEach(() => {
    mockScheme = 'light';
  });

  it('shows the black-tagline wordmark in light mode', () => {
    render(<Wordmark />);
    expect(screen.getByLabelText('Sisig Eh!').props.source).toEqual(wordmarkLight);
  });

  it('shows the white-tagline wordmark in dark mode', () => {
    mockScheme = 'dark';
    render(<Wordmark />);
    expect(screen.getByLabelText('Sisig Eh!').props.source).toEqual(wordmarkDark);
  });

  it('is hidden from screen readers when decorative', () => {
    render(<Wordmark decorative />);
    const image = screen.getByTestId('wordmark', { includeHiddenElements: true });
    expect(image.props.accessible).toBe(false);
    expect(image.props.accessibilityLabel).toBeUndefined();
    expect(screen.queryByLabelText('Sisig Eh!')).toBeNull();
  });

  it.each(['wordmark-light.png', 'wordmark-dark.png'])(
    '%s matches the size the aspect ratio is computed from',
    (file) => {
      const bytes = readFileSync(join(__dirname, '../../assets/brand', file));
      expect({ width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }).toEqual(
        WORDMARK_SIZE
      );
    }
  );
});

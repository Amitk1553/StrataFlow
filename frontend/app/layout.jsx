import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import './globals.css';

export const metadata = { title: 'StrataFlow · Road inspection workspace', description: 'Road inspection requests and layer progress.' };
export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}

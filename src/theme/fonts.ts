import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { NunitoSans_400Regular } from '@expo-google-fonts/nunito-sans/400Regular';
import { NunitoSans_700Bold } from '@expo-google-fonts/nunito-sans/700Bold';
import { NunitoSans_800ExtraBold } from '@expo-google-fonts/nunito-sans/800ExtraBold';

import { fontNames as fonts } from './tokens';

// Map of family name -> font file, for expo-font's useFonts.
export const fontFiles = {
  [fonts.display.regular]: NunitoSans_400Regular,
  [fonts.display.bold]: NunitoSans_700Bold,
  [fonts.display.extraBold]: NunitoSans_800ExtraBold,
  [fonts.body.regular]: Inter_400Regular,
  [fonts.body.semiBold]: Inter_600SemiBold,
  [fonts.body.bold]: Inter_700Bold,
};

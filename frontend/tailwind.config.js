/** tailwind.config.js
 * Palette ENSPD : bleu (couleur primaire de l'école) + blanc + vert (statuts/succès,
 * déjà présent auparavant) + noir/gris (texte). Le bleu remplace le vert comme couleur
 * dominante de l'interface (en-tête, boutons, liens, focus) ; le vert ("forest") reste
 * utilisé pour les indicateurs de statut positif (compte activé, réussite, etc.).
 */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts}'],
  theme: {
    extend: {
      colors: {
        // Bleu ENSPD — couleur PRIMAIRE (en-tête, boutons, liens, focus).
        // ⚠️ Teinte approximative : si l'ENSPD a une charte graphique avec un hex
        // précis, remplace simplement les valeurs ci-dessous (un seul endroit à changer).
        bleu: {
          50: '#EAF1FB',
          100: '#CFE0F5',
          400: '#3B82C4',
          500: '#2563A6',
          600: '#154D8A',
          700: '#0F3868',
          800: '#0A2547',
        },
        // Vert — conservé pour les statuts positifs (compte activé, réussite...).
        forest: {
          50: '#ECF3EF',
          100: '#D6E5DD',
          400: '#52B788',
          500: '#40916C',
          600: '#2D6A4F',
          700: '#1B4332',
          800: '#13301F',
        },
      },
      fontFamily: {
        // Police système : zéro téléchargement, idéal en environnement frugal.
        sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

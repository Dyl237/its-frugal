// useAntiCopy.js
// Règle d'or globale : impossible de copier / couper depuis la plateforme
// ni de coller dans les champs de saisie.
//
// Ce composable centralise la logique pour rester DRY. On l'utilise de deux façons :
//   1. <div v-bind="protectedBlock"> ... </div>   -> contenu protégé (lecture seule)
//   2. <textarea v-bind="protectedInput"> ... </textarea> -> saisie protégée (pas de collage)
//
// Note de sécurité : aucune protection front n'est infaillible (DevTools, OCR...).
// L'objectif ici est pédagogique : empêcher le copier-coller « réflexe »
// pour forcer l'assimilation réelle, pas de bloquer un attaquant déterminé.

const block = (e: Event) => {
  e.preventDefault()
  return false
}

export function useAntiCopy() {
  // À appliquer sur un bloc de CONTENU (cours, énoncé d'examen) : lecture seule.
  const protectedBlock = {
    onCopy: block,
    onCut: block,
    onContextmenu: block, // pas de clic droit -> "Copier"
    onDragstart: block, // pas de glisser-déposer du texte
    class: 'select-none', // Tailwind : désactive la sélection de texte
  }

  // À appliquer sur un CHAMP DE SAISIE : on autorise la frappe, on bloque le collage.
  const protectedInput = {
    onPaste: block,
    onDrop: block, // pas de glisser-déposer dans le champ
    onContextmenu: block, // pas de menu "Coller"
  }

  return { protectedBlock, protectedInput }
}

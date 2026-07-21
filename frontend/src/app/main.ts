import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from '@/app/App.vue'
import router from '@/router/index.ts'
import '@/assets/style/tailwind.css'

const app = createApp(App)

app.use(createPinia())
app.use(router)

// RÈGLE D'OR GLOBALE — filet de sécurité au niveau document.
// Les vues ajoutent en plus @copy.prevent / @paste.prevent locaux + select-none.
// On laisse passer le collage UNIQUEMENT dans les champs explicitement autorisés
// (marqués data-allow-paste, ex : la zone d'import de cours de l'enseignant).
document.addEventListener('copy', (e) => e.preventDefault())
document.addEventListener('cut', (e) => e.preventDefault())
document.addEventListener('paste', (e) => {
  const el = e.target as HTMLElement | null
  const allowed = el?.closest?.('[data-allow-paste]')
  if (!allowed) e.preventDefault()
})

app.mount('#app')

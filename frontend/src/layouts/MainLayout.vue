<script setup lang="ts">
// MainLayout.vue — Coque de l'application : navbar adaptative + zone de contenu.
// La règle anti-copie globale s'applique aussi au document entier via main.js
// (cf. directives globales), ici on garde le layout léger.
import AppNavbar from '@/components/AppNavbar.vue'
</script>

<template>
  <div class="flex min-h-screen flex-col bg-gray-50 text-gray-800 antialiased">
    <AppNavbar />

    <main class="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
      <!-- Transition légère : aucune animation coûteuse pour rester frugal -->
      <RouterView v-slot="{ Component }">
        <component :is="Component" />
      </RouterView>
    </main>

    <footer class="border-t border-gray-200 bg-white py-3 text-center text-xs text-gray-400"> ITS Frugal &middot; Système Tutoriel Intelligent &middot; IA locale (EduAI) &middot; Optimisé connexions instables
    </footer>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { startSync } from '@/services/sync'

// Synchronisation avec la BASE PARTAGÉE (PostgreSQL via l'API) : tous les appareils
// voient les mêmes données (comptes, salles, devoirs, présences).
onMounted(startSync)

import { RouterView } from 'vue-router'
</script>

<template>
  <RouterView />
</template>

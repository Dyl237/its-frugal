import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import StatCard from '@/views/StatCard.vue'

describe('StatCard', () => {
  it('affiche le libellé et la valeur', () => {
    const wrapper = mount(StatCard, {
      props: { label: 'Étudiants', value: 42, hint: 'test' },
    })
    expect(wrapper.text()).toContain('Étudiants')
    expect(wrapper.text()).toContain('42')
  })
})

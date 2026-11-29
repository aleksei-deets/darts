<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { playerKey } from '@/features/matches/domain/player'
import { useI18n } from '@/shared/i18n/useI18n'
import type { TournamentParticipant } from '../domain/types'
import TournamentFinishConfirm from './TournamentFinishConfirm.vue'

const props = defineProps<{
  participants: TournamentParticipant[]
}>()

const emit = defineEmits<{
  finish: [winnerId: string]
  back: []
}>()

const { t } = useI18n()

const step = shallowRef<'enter' | 'confirm'>('enter')
const name = shallowRef('')
const isDirty = shallowRef(false)

const winner = computed(() => {
  const key = playerKey(name.value)
  return key ? (props.participants.find((p) => playerKey(p.name) === key) ?? null) : null
})

const errorText = computed(() => (isDirty.value && !winner.value ? t('playoff_winner_error') : ''))

function onSubmit(): void {
  isDirty.value = true
  if (winner.value) step.value = 'confirm'
}

function onConfirm(): void {
  if (winner.value) emit('finish', winner.value.id)
}
</script>

<template>
  <section class="card shadow-sm border-0">
    <div class="card-header bg-white fw-bold d-flex flex-wrap align-items-center gap-2">
      ⚔️ {{ t('playoff_title') }}
      <span class="badge text-bg-secondary fw-normal">{{ t('badge_in_development') }}</span>
    </div>

    <div class="card-body">
      <div class="alert alert-info small mb-3" role="status">
        {{ t('playoff_in_development_text') }}
      </div>

      <form v-if="step === 'enter'" novalidate @submit.prevent="onSubmit">
        <label class="form-label fw-bold" for="playoffWinner">{{ t('label_playoff_winner') }}</label>
        <input
          id="playoffWinner"
          v-model="name"
          type="text"
          class="form-control"
          :class="{ 'is-invalid': errorText }"
          list="playoffWinnerOptions"
          :placeholder="t('placeholder_playoff_winner')"
          autocomplete="off"
          maxlength="40"
          @input="isDirty = false"
        />
        <datalist id="playoffWinnerOptions">
          <option v-for="participant in participants" :key="participant.id" :value="participant.name" />
        </datalist>
        <div class="invalid-feedback">{{ errorText }}</div>

        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3">
          <button type="button" class="btn btn-link px-0 text-decoration-none" @click="emit('back')">
            {{ t('btn_back_to_stage_choice') }}
          </button>
          <button type="submit" class="btn btn-success">{{ t('btn_finish_tournament') }}</button>
        </div>
      </form>

      <TournamentFinishConfirm
        v-else
        :winner-name="winner?.name ?? null"
        @confirm="onConfirm"
        @cancel="step = 'enter'"
      />
    </div>
  </section>
</template>

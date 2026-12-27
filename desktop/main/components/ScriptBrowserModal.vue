<template>
  <ModalTemplate v-model="open" size-class="max-w-3xl">
    <template #default>
      <DialogTitle class="text-lg font-semibold text-zinc-100">
        Community Save Scripts
      </DialogTitle>

      <div v-if="error" class="rounded-md bg-red-600/10 p-4">
        <p class="text-sm text-red-500">{{ error }}</p>
      </div>

      <!-- Script list view -->
      <div v-if="!selectedScript" class="space-y-3">
        <div
          v-if="scripts.length === 0 && !loading"
          class="text-center py-8 text-zinc-400"
        >
          <CodeBracketIcon class="mx-auto size-12 text-zinc-600" />
          <p class="mt-2">No community scripts available</p>
          <p class="text-sm text-zinc-500">
            Scripts are fetched from the community repository
          </p>
        </div>

        <div
          v-for="script in scripts"
          :key="script.slug"
          class="rounded-lg bg-zinc-800/50 p-4 cursor-pointer hover:bg-zinc-800/70 transition-colors"
          @click="() => selectScript(script)"
        >
          <div class="flex items-center justify-between">
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <p class="font-medium text-zinc-100 truncate">
                  {{ script.slug }}
                </p>
                <span
                  class="text-xs px-2 py-0.5 rounded-full flex-shrink-0"
                  :class="typeClass(script.type)"
                >
                  {{ script.type }}
                </span>
                <span
                  class="text-xs px-2 py-0.5 rounded-full flex-shrink-0"
                  :class="verificationClass(script.verificationStatus)"
                >
                  {{ formatVerification(script.verificationStatus) }}
                </span>
              </div>
              <div class="flex items-center gap-3 mt-1">
                <span class="text-sm text-zinc-400">
                  {{ renderStars(script.averageRating) }}
                  {{ script.averageRating.toFixed(1) }}
                  <span class="text-zinc-500">
                    ({{ script.totalRatings }})
                  </span>
                </span>
              </div>
            </div>
            <ChevronRightIcon class="size-5 text-zinc-500 flex-shrink-0" />
          </div>
        </div>
      </div>

      <!-- Script detail view -->
      <div v-else class="space-y-4">
        <button
          @click="selectedScript = null"
          class="flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-200"
        >
          <ChevronLeftIcon class="size-4" />
          Back to list
        </button>

        <div>
          <div class="flex items-center gap-2">
            <h3 class="text-lg font-semibold text-zinc-100">
              {{ selectedScript.slug }}
            </h3>
            <span
              class="text-xs px-2 py-0.5 rounded-full"
              :class="typeClass(selectedScript.type)"
            >
              {{ selectedScript.type }}
            </span>
            <span
              class="text-xs px-2 py-0.5 rounded-full"
              :class="verificationClass(selectedScript.verificationStatus)"
            >
              {{ formatVerification(selectedScript.verificationStatus) }}
            </span>
          </div>
          <p class="text-sm text-zinc-400 mt-1">
            {{ renderStars(selectedScript.averageRating) }}
            {{ selectedScript.averageRating.toFixed(1) }} ({{
              selectedScript.totalRatings
            }}
            ratings)
          </p>
        </div>

        <!-- Script content -->
        <div
          v-if="scriptContent"
          class="rounded-lg bg-zinc-950 p-4 max-h-64 overflow-y-auto"
        >
          <pre class="text-xs text-zinc-300 whitespace-pre-wrap">{{
            scriptContent.content
          }}</pre>
        </div>
        <div v-else-if="loading" class="text-center py-4 text-zinc-500">
          Loading script content...
        </div>

        <!-- Ratings section -->
        <div class="border-t border-zinc-800 pt-4">
          <h4 class="text-sm font-semibold text-zinc-300 mb-3">Ratings</h4>

          <!-- Submit rating -->
          <div class="rounded-lg bg-zinc-800/50 p-4 mb-4">
            <p class="text-sm text-zinc-400 mb-2">Your rating</p>
            <div class="flex items-center gap-1 mb-3">
              <button
                v-for="star in 5"
                :key="star"
                @click="() => (userRating = star)"
                class="p-0.5 transition-transform hover:scale-110"
                :class="
                  star <= (userRating ?? 0)
                    ? 'text-yellow-400'
                    : 'text-zinc-600'
                "
              >
                <StarIcon class="size-6" />
              </button>
            </div>
            <textarea
              v-model="userComment"
              placeholder="Optional comment..."
              rows="2"
              class="w-full rounded-md bg-zinc-900 border-zinc-700 text-sm text-zinc-100 placeholder-zinc-500 px-3 py-2"
            />
            <button
              @click="() => handleSubmitRating()"
              :disabled="loading || !userRating"
              class="mt-2 rounded-md bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Submit Rating
            </button>
          </div>

          <!-- Ratings list -->
          <div v-if="ratingsInfo?.ratings.length" class="space-y-2">
            <div
              v-for="(rating, idx) in ratingsInfo.ratings"
              :key="idx"
              class="rounded-lg bg-zinc-800/30 p-3"
            >
              <div class="flex items-center justify-between">
                <span class="text-sm font-medium text-zinc-200">
                  {{ rating.user.displayName }}
                </span>
                <span class="text-sm text-yellow-400">
                  {{ renderStars(rating.rating) }}
                </span>
              </div>
              <p v-if="rating.comment" class="text-sm text-zinc-400 mt-1">
                {{ rating.comment }}
              </p>
            </div>
          </div>
          <p v-else class="text-sm text-zinc-500">No ratings yet</p>
        </div>

        <div v-if="statusMessage" class="rounded-md bg-green-600/10 p-4">
          <p class="text-sm text-green-500">{{ statusMessage }}</p>
        </div>
      </div>
    </template>

    <template #buttons="{ close }">
      <button
        v-if="!selectedScript"
        @click="() => handleRefresh()"
        :disabled="loading"
        class="mt-2 w-full rounded-md bg-zinc-700 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-600 disabled:opacity-50 sm:mt-0 sm:w-fit"
      >
        Refresh
      </button>
      <button
        @click="close"
        class="mt-2 w-full rounded-md bg-zinc-700 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-600 sm:mt-0 sm:w-fit"
      >
        Close
      </button>
    </template>
  </ModalTemplate>
</template>

<script setup lang="ts">
import { DialogTitle } from "@headlessui/vue";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CodeBracketIcon,
  StarIcon,
} from "@heroicons/vue/24/outline";
import { StarIcon as StarIconSolid } from "@heroicons/vue/24/solid";
import {
  useCloudSaves,
  type ScriptEntry,
  type ScriptContent,
  type ScriptRatingInfo,
} from "~/composables/cloud-saves";

const open = defineModel<boolean>({ default: false });
const props = defineProps<{
  gameId: string;
}>();

const {
  scripts,
  loading,
  error,
  listScripts,
  getScript,
  getScriptRatings,
  submitRating,
} = useCloudSaves(props.gameId);

const selectedScript = ref<ScriptEntry | null>(null);
const scriptContent = ref<ScriptContent | null>(null);
const ratingsInfo = ref<ScriptRatingInfo | null>(null);
const userRating = ref<number | null>(null);
const userComment = ref("");
const statusMessage = ref<string | null>(null);

watch(open, async (isOpen) => {
  if (isOpen) {
    selectedScript.value = null;
    statusMessage.value = null;
    await handleRefresh();
  }
});

async function handleRefresh() {
  await listScripts();
}

async function selectScript(script: ScriptEntry) {
  selectedScript.value = script;
  statusMessage.value = null;
  userRating.value = null;
  userComment.value = "";

  const [content, ratings] = await Promise.all([
    getScript(script.slug),
    getScriptRatings(script.slug),
  ]);
  scriptContent.value = content;
  ratingsInfo.value = ratings;
  if (ratings?.userRating) {
    userRating.value = ratings.userRating;
  }
}

async function handleSubmitRating() {
  if (!selectedScript.value || !userRating.value) return;

  statusMessage.value = null;
  const ok = await submitRating(
    selectedScript.value.slug,
    userRating.value,
    userComment.value || undefined,
  );
  if (ok) {
    statusMessage.value = "Rating submitted!";
    // Refresh ratings
    const ratings = await getScriptRatings(selectedScript.value.slug);
    ratingsInfo.value = ratings;
    // Refresh script list to update average
    await listScripts();
  }
}

function renderStars(rating: number): string {
  const full = Math.round(rating);
  return "★".repeat(full) + "☆".repeat(5 - full);
}

function typeClass(type: string): string {
  return type === "rhai"
    ? "bg-blue-900/50 text-blue-400"
    : "bg-purple-900/50 text-purple-400";
}

function verificationClass(status: string): string {
  const classes: Record<string, string> = {
    VERIFIED: "bg-green-900/50 text-green-400",
    PENDING: "bg-yellow-900/50 text-yellow-400",
    REJECTED: "bg-red-900/50 text-red-400",
    NEEDS_WORK: "bg-orange-900/50 text-orange-400",
  };
  return classes[status] ?? "bg-zinc-800 text-zinc-400";
}

function formatVerification(status: string): string {
  const labels: Record<string, string> = {
    VERIFIED: "Verified",
    PENDING: "Pending",
    REJECTED: "Rejected",
    NEEDS_WORK: "Needs Work",
  };
  return labels[status] ?? status;
}
</script>

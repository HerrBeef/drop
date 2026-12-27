<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-200"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-150"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open"
        class="fixed inset-0 z-50 bg-zinc-950/75"
        @click="open = false"
      />
    </Transition>
    <Transition
      enter-active-class="transition-transform duration-300"
      enter-from-class="translate-y-full"
      enter-to-class="translate-y-0"
      leave-active-class="transition-transform duration-200"
      leave-from-class="translate-y-0"
      leave-to-class="translate-y-full"
    >
      <div
        v-if="open"
        class="fixed bottom-0 left-0 right-0 z-50 bg-zinc-900 rounded-t-2xl max-h-[85vh] overflow-y-auto"
      >
        <!-- Header -->
        <div
          class="sticky top-0 bg-zinc-900 px-4 py-4 border-b border-zinc-800 flex items-center justify-between"
        >
          <h2 class="text-lg font-semibold">
            {{ selectedScript ? selectedScript.slug : "Community Scripts" }}
          </h2>
          <button
            @click="handleClose"
            class="p-1 text-zinc-400 hover:text-zinc-200"
          >
            <XMarkIcon class="h-6 w-6" />
          </button>
        </div>

        <div class="p-4 space-y-4">
          <div
            v-if="error"
            class="rounded-lg bg-red-900/30 border border-red-800 p-3"
          >
            <p class="text-sm text-red-400">{{ error }}</p>
          </div>

          <div
            v-if="statusMessage"
            class="rounded-lg bg-green-900/30 border border-green-800 p-3"
          >
            <p class="text-sm text-green-400">{{ statusMessage }}</p>
          </div>

          <!-- List view -->
          <div v-if="!selectedScript" class="space-y-3">
            <div
              v-if="scripts.length === 0 && !loading"
              class="text-center py-8 text-zinc-500"
            >
              <CodeBracketIcon class="mx-auto h-10 w-10 mb-2 text-zinc-600" />
              <p class="text-sm">No community scripts available</p>
            </div>

            <div
              v-for="script in scripts"
              :key="script.slug"
              class="bg-zinc-800 rounded-lg p-4 cursor-pointer active:bg-zinc-700 transition-colors"
              @click="() => selectScript(script)"
            >
              <div class="flex items-center justify-between">
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2 flex-wrap">
                    <p class="font-medium text-sm truncate">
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
                  <p class="text-xs text-zinc-400 mt-1">
                    {{ renderStars(script.averageRating) }}
                    {{ script.averageRating.toFixed(1) }} ({{
                      script.totalRatings
                    }})
                  </p>
                </div>
                <ChevronRightIcon class="h-5 w-5 text-zinc-500 flex-shrink-0" />
              </div>
            </div>
          </div>

          <!-- Detail view -->
          <div v-else class="space-y-4">
            <button
              @click="selectedScript = null"
              class="flex items-center gap-1 text-sm text-zinc-400"
            >
              <ChevronLeftIcon class="h-4 w-4" />
              Back
            </button>

            <div class="flex items-center gap-2 flex-wrap">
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
              <span class="text-xs text-zinc-400">
                {{ renderStars(selectedScript.averageRating) }}
                {{ selectedScript.averageRating.toFixed(1) }} ({{
                  selectedScript.totalRatings
                }})
              </span>
            </div>

            <!-- Script content -->
            <div
              v-if="scriptContent"
              class="bg-zinc-950 rounded-lg p-3 max-h-48 overflow-y-auto"
            >
              <pre class="text-xs text-zinc-300 whitespace-pre-wrap">{{
                scriptContent.content
              }}</pre>
            </div>
            <div
              v-else-if="loading"
              class="text-center py-4 text-zinc-500 text-sm"
            >
              Loading...
            </div>

            <!-- Rating input -->
            <div class="border-t border-zinc-800 pt-4">
              <p class="text-sm text-zinc-400 mb-2">Your rating</p>
              <div class="flex items-center gap-1 mb-3">
                <button
                  v-for="star in 5"
                  :key="star"
                  @click="() => (userRating = star)"
                  class="p-1"
                  :class="
                    star <= (userRating ?? 0)
                      ? 'text-yellow-400'
                      : 'text-zinc-600'
                  "
                >
                  <StarIcon class="h-7 w-7" />
                </button>
              </div>
              <textarea
                v-model="userComment"
                placeholder="Optional comment..."
                rows="2"
                class="w-full bg-zinc-800 border-zinc-700 rounded-lg px-3 py-2 text-sm focus:ring-blue-500 focus:border-blue-500"
              />
              <button
                @click="handleSubmitRating"
                :disabled="loading || !userRating"
                class="mt-2 w-full py-2 px-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors"
              >
                Submit Rating
              </button>
            </div>

            <!-- Ratings list -->
            <div v-if="ratingsInfo?.ratings.length" class="space-y-2">
              <p class="text-sm font-semibold text-zinc-300">Ratings</p>
              <div
                v-for="(rating, idx) in ratingsInfo.ratings"
                :key="idx"
                class="bg-zinc-800 rounded-lg p-3"
              >
                <div class="flex items-center justify-between">
                  <span class="text-sm font-medium">
                    {{ rating.user.displayName }}
                  </span>
                  <span class="text-sm text-yellow-400">
                    {{ renderStars(rating.rating) }}
                  </span>
                </div>
                <p v-if="rating.comment" class="text-xs text-zinc-400 mt-1">
                  {{ rating.comment }}
                </p>
              </div>
            </div>
            <p v-else class="text-sm text-zinc-500">No ratings yet</p>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import {
  XMarkIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CodeBracketIcon,
  StarIcon,
} from "@heroicons/vue/24/outline";
import {
  useCloudSaves,
  type ScriptEntry,
  type ScriptContent,
  type ScriptRatingInfo,
} from "~/composables/useCloudSaves";

const open = defineModel<boolean>({ default: false });
const props = defineProps<{
  packageName: string;
  gameId: string;
}>();

const {
  scripts,
  loading,
  error,
  statusMessage,
  listScripts,
  getScript,
  getScriptRatings,
  submitRating,
} = useCloudSaves(props.packageName, props.gameId);

const selectedScript = ref<ScriptEntry | null>(null);
const scriptContent = ref<ScriptContent | null>(null);
const ratingsInfo = ref<ScriptRatingInfo | null>(null);
const userRating = ref<number | null>(null);
const userComment = ref("");

watch(open, async (isOpen) => {
  if (isOpen) {
    selectedScript.value = null;
    statusMessage.value = null;
    await listScripts();
  }
});

function handleClose() {
  if (selectedScript.value) {
    selectedScript.value = null;
  } else {
    open.value = false;
  }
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
    const ratings = await getScriptRatings(selectedScript.value.slug);
    ratingsInfo.value = ratings;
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

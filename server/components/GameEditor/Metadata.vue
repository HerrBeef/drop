<!-- eslint-disable vue/no-v-html -->
<template>
  <div v-if="game!">
    <div class="grow flex flex-col xl:flex-row gap-y-8">
      <div class="grow w-full h-full px-6 py-4 flex flex-col">
        <div
          class="flex flex-col lg:flex-row lg:justify-between items-start lg:items-center gap-2"
        >
          <div class="inline-flex items-center gap-4">
            <!-- icon image -->
            <img :src="coreMetadataIconUrl" class="size-20" />
            <div>
              <h1
                class="text-2xl xl:text-5xl font-bold font-display text-zinc-100"
              >
                {{ game.mName }}
              </h1>
              <p class="mt-1 text-sm xl:text-lg text-zinc-400">
                {{ game.mShortDescription }}
              </p>
            </div>
          </div>
          <button
            type="button"
            class="relative inline-flex gap-x-3 items-center rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            @click="() => (showEditCoreMetadata = true)"
          >
            {{ $t("common.edit") }} <PencilIcon class="size-4" />
          </button>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-8">
          <SelectorMultiItem
            v-model="currentTags"
            :items="tags"
            :create="createTag"
          />
          <div class="flex flex-col">
            <label
              for="releaseDate"
              class="text-sm/6 font-medium text-zinc-100"
            >
              {{ $t("library.admin.game.editReleaseDate") }}
            </label>
            <div class="mt-2">
              <input
                id="releaseDate"
                v-model="releaseDate"
                type="date"
                name="releaseDate"
                class="block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
              />
            </div>
          </div>
          <div class="flex flex-col">
            <label class="text-sm/6 font-medium text-zinc-100">
              {{ $t("library.admin.game.ageRatings") }}
            </label>
            <div class="mt-2 space-y-2">
              <div
                v-for="(ar, idx) in ageRatings"
                :key="ar.organization"
                class="flex items-center gap-2"
              >
                <span
                  class="inline-flex items-center rounded-full bg-zinc-800 px-2.5 py-0.5 text-sm font-medium text-zinc-100"
                >
                  {{
                    $t("library.admin.game.ageRatingLabel", {
                      organization: ar.organization,
                      rating: ar.rating,
                    })
                  }}
                </span>
                <button
                  type="button"
                  class="text-red-400 hover:text-red-300 text-sm"
                  @click="() => removeAgeRating(idx)"
                >
                  {{ $t("library.admin.game.removeAgeRating") }}
                </button>
              </div>
              <p
                v-if="ageRatings.length === 0 && !showAddAgeRating"
                class="text-sm text-zinc-400"
              >
                {{ $t("library.admin.game.ageRatingsEmpty") }}
              </p>
              <div v-if="showAddAgeRating" class="flex items-center gap-2">
                <select
                  v-model="newAgeRatingOrg"
                  class="rounded-md bg-zinc-800 px-2 py-1 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 focus:outline-blue-600"
                >
                  <option
                    v-for="org in availableOrganizations"
                    :key="org"
                    :value="org"
                  >
                    {{ org }}
                  </option>
                </select>
                <select
                  v-model="newAgeRatingValue"
                  :disabled="!newAgeRatingOrg"
                  class="rounded-md bg-zinc-800 px-2 py-1 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 focus:outline-blue-600"
                >
                  <option
                    v-for="r in newAgeRatingOrgValues"
                    :key="r"
                    :value="r"
                  >
                    {{ r }}
                  </option>
                </select>
                <button
                  type="button"
                  class="rounded-md bg-blue-600 px-2 py-1 text-sm font-semibold text-white hover:bg-blue-500"
                  :disabled="!newAgeRatingOrg || !newAgeRatingValue"
                  @click="addAgeRating"
                >
                  {{ $t("add") }}
                </button>
                <button
                  type="button"
                  class="text-zinc-400 hover:text-zinc-300 text-sm"
                  @click="showAddAgeRating = false"
                >
                  {{ $t("cancel") }}
                </button>
              </div>
              <button
                v-if="!showAddAgeRating && availableOrganizations.length > 0"
                type="button"
                class="text-sm text-blue-400 hover:text-blue-300"
                @click="showAddAgeRating = true"
              >
                {{ $t("library.admin.game.addAgeRating") }}
              </button>
            </div>
          </div>
        </div>

        <!-- image carousel pick -->
        <div class="border-b border-zinc-700">
          <div class="border-b border-zinc-700 py-4">
            <div
              class="-ml-4 -mt-4 flex flex-wrap items-center justify-between sm:flex-nowrap"
            >
              <div class="ml-4 mt-4">
                <h3 class="text-base font-semibold text-zinc-100">
                  {{ $t("library.admin.game.imageCarousel") }}
                </h3>
                <p class="mt-1 text-sm text-zinc-400 max-w-lg">
                  {{ $t("library.admin.game.imageCarouselDescription") }}
                </p>
              </div>
              <div class="ml-4 mt-4 shrink-0">
                <button
                  type="button"
                  class="relative inline-flex items-center rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                  @click="setCarouselModalOpen(true)"
                >
                  {{ $t("library.admin.game.addImageCarousel") }}
                </button>
              </div>
            </div>
          </div>
          <div
            v-if="game.mImageCarouselObjectIds.length == 0"
            class="text-zinc-400 text-center py-8"
          >
            {{ $t("library.admin.game.imageCarouselEmpty") }}
          </div>

          <draggable
            v-else
            :list="game.mImageCarouselObjectIds"
            class="w-full flex flex-row gap-x-4 overflow-x-auto my-2 py-4"
            @update="() => updateImageCarousel()"
          >
            <template #item="{ element }: { element: string }">
              <div class="relative group min-w-fit">
                <img :src="useObject(element)" class="h-48 w-auto" />
                <div
                  class="transition-all lg:opacity-0 lg:group-hover:opacity-100 absolute inset-0 flex flex-col items-center justify-center gap-y-2 bg-zinc-950/50"
                >
                  <button
                    type="button"
                    class="inline-flex items-center gap-x-1.5 rounded-md bg-blue-600 px-1.5 py-0.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 transition-all duration-200 hover:scale-105 hover:shadow-lg hover:shadow-blue-500/25 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                    @click="() => removeImageFromCarousel(element)"
                  >
                    {{ $t("library.admin.game.removeImageCarousel") }}
                  </button>
                </div>
              </div>
            </template>
          </draggable>
        </div>

        <!-- description editor -->
        <div
          class="mt-4 grow flex flex-col w-full space-y-4 border border-zinc-800 rounded overflow-hidden p-2"
        >
          <!-- toolbar -->
          <div
            class="h-8 bg-zinc-800 rounded inline-flex gap-x-4 items-center justify-start p-2"
          >
            <div>
              <CheckIcon
                v-if="descriptionSaving == DescriptionSavingState.NotLoading"
                class="size-5 text-zinc-100"
              />
              <div
                v-else-if="descriptionSaving == DescriptionSavingState.Waiting"
              >
                <PencilIcon class="animate-pulse size-5 text-zinc-100" />
              </div>
              <div
                v-else-if="descriptionSaving == DescriptionSavingState.Loading"
                role="status"
              >
                <svg
                  aria-hidden="true"
                  class="w-5 h-5 text-transparent animate-spin fill-white"
                  viewBox="0 0 100 101"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M100 50.5908C100 78.2051 77.6142 100.591 50 100.591C22.3858 100.591 0 78.2051 0 50.5908C0 22.9766 22.3858 0.59082 50 0.59082C77.6142 0.59082 100 22.9766 100 50.5908ZM9.08144 50.5908C9.08144 73.1895 27.4013 91.5094 50 91.5094C72.5987 91.5094 90.9186 73.1895 90.9186 50.5908C90.9186 27.9921 72.5987 9.67226 50 9.67226C27.4013 9.67226 9.08144 27.9921 9.08144 50.5908Z"
                    fill="currentColor"
                  />
                  <path
                    d="M93.9676 39.0409C96.393 38.4038 97.8624 35.9116 97.0079 33.5539C95.2932 28.8227 92.871 24.3692 89.8167 20.348C85.8452 15.1192 80.8826 10.7238 75.2124 7.41289C69.5422 4.10194 63.2754 1.94025 56.7698 1.05124C51.7666 0.367541 46.6976 0.446843 41.7345 1.27873C39.2613 1.69328 37.813 4.19778 38.4501 6.62326C39.0873 9.04874 41.5694 10.4717 44.0505 10.1071C47.8511 9.54855 51.7191 9.52689 55.5402 10.0491C60.8642 10.7766 65.9928 12.5457 70.6331 15.2552C75.2735 17.9648 79.3347 21.5619 82.5849 25.841C84.9175 28.9121 86.7997 32.2913 88.1811 35.8758C89.083 38.2158 91.5421 39.6781 93.9676 39.0409Z"
                    fill="currentFill"
                  />
                </svg>
                <span class="sr-only">{{ $t("common.srLoading") }}</span>
              </div>
            </div>

            <button @click="() => (showAddImageDescriptionModal = true)">
              <PhotoIcon
                class="transition size-5 text-zinc-100 hover:text-zinc-300"
              />
            </button>

            <button
              class="block lg:hidden"
              @click="
                () => (mobileShowFinalDescription = !mobileShowFinalDescription)
              "
            >
              <DocumentIcon
                v-if="!mobileShowFinalDescription"
                class="transition size-5 text-zinc-100 hover:text-zinc-300"
              />
              <PencilIcon
                v-else
                class="transition size-5 text-zinc-100 hover:text-zinc-300"
              />
            </button>
          </div>
          <!-- edit area -->
          <div class="grid lg:grid-cols-2 lg:gap-x-8 grow">
            <!-- editing box -->
            <div
              :class="[
                mobileShowFinalDescription ? 'hidden' : 'block',
                'lg:block',
              ]"
            >
              <textarea
                ref="descriptionEditor"
                v-model="game.mDescription"
                class="grow h-full w-full bg-zinc-950/30 text-zinc-100 border-zinc-900 rounded"
                @keydown="handleDescriptionKeydown"
                @paste="handleDescriptionPaste"
              />
            </div>
            <!-- result box -->
            <div
              :class="[
                mobileShowFinalDescription ? 'block' : 'hidden',
                'lg:block prose prose-invert prose-blue bg-zinc-950/30 rounded px-4 py-3',
              ]"
              v-html="descriptionHTML"
            />
          </div>
        </div>
      </div>
      <div
        class="lg:overflow-y-auto lg:border-l lg:border-zinc-800 lg:block lg:inset-y-0 lg:z-50 lg:w-[30vw] flex flex-col gap-y-8 px-6 py-4"
      >
        <!-- image library -->
        <div>
          <div class="border-b border-zinc-800 pb-3">
            <div
              class="flex flex-wrap items-center justify-between sm:flex-nowrap gap-4"
            >
              <div>
                <h3
                  class="text-base font-semibold font-display leading-6 text-zinc-100"
                >
                  {{ $t("library.admin.game.imageLibrary") }}
                </h3>
                <p class="mt-1 text-sm text-zinc-400 max-w-lg">
                  {{ $t("library.admin.game.imageLibraryDescription") }}
                </p>
              </div>
              <div class="flex-shrink-0 flex gap-x-2">
                <button
                  type="button"
                  class="relative inline-flex items-center rounded-md bg-zinc-700 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-zinc-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-600"
                  @click="() => openProviderImagesModal()"
                >
                  <PhotoIcon class="size-4 mr-1.5" />
                  {{ $t("library.admin.game.browseProviderImages") }}
                </button>
                <button
                  type="button"
                  class="relative inline-flex items-center rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                  @click="() => (showUploadModal = true)"
                >
                  {{ $t("upload") }}
                </button>
              </div>
            </div>
          </div>
          <div class="mt-3 grid grid-cols-2 grid-flow-dense gap-8">
            <div
              v-for="(image, imageIdx) in game.mImageLibraryObjectIds"
              :key="imageIdx"
              class="group relative flex items-center bg-zinc-950/30"
            >
              <img :src="useObject(image)" class="w-full h-auto" />
              <div
                class="transition-all lg:opacity-0 lg:group-hover:opacity-100 absolute inset-0 flex flex-col items-center justify-center gap-y-2 bg-zinc-950/50"
              >
                <button
                  v-if="image !== game.mBannerObjectId"
                  type="button"
                  class="inline-flex items-center gap-x-1.5 rounded-md bg-blue-600 px-1.5 py-0.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 transition-all duration-200 hover:scale-105 hover:shadow-lg hover:shadow-blue-500/25 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                  @click="() => updateBannerImage(image)"
                >
                  {{ $t("library.admin.game.setBanner") }}
                </button>
                <button
                  v-if="image !== game.mCoverObjectId"
                  type="button"
                  class="inline-flex items-center gap-x-1.5 rounded-md bg-blue-600 px-1.5 py-0.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 transition-all duration-200 hover:scale-105 hover:shadow-lg hover:shadow-blue-500/25 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                  @click="() => updateCoverImage(image)"
                >
                  {{ $t("library.admin.game.setCover") }}
                </button>
                <button
                  type="button"
                  class="inline-flex items-center gap-x-1.5 rounded-md bg-red-600 px-1.5 py-0.5 text-sm font-semibold text-white shadow-sm hover:bg-red-500 transition-all duration-200 hover:scale-105 hover:shadow-lg hover:shadow-red-500/25 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                  @click="() => deleteImage(image)"
                >
                  {{ $t("library.admin.game.deleteImage") }}
                </button>
              </div>
              <div
                v-if="
                  image === game.mBannerObjectId ||
                  image === game.mCoverObjectId
                "
                class="absolute bottom-0 left-0 flex flex-row gap-x-1 p-1"
              >
                <span
                  v-for="[key] of (
                    [
                      [
                        $t('library.admin.game.currentBanner'),
                        image === game.mBannerObjectId,
                      ],
                      [
                        $t('library.admin.game.currentCover'),
                        image === game.mCoverObjectId,
                      ],
                    ] as const
                  ).filter((e) => e[1])"
                  :key="key"
                  class="inline-flex items-center rounded-full bg-blue-900 px-2 py-1 text-xs font-medium text-blue-100"
                  >{{ key }}</span
                >
              </div>
            </div>
          </div>
        </div>

        <!-- redistributables -->
        <div>
          <div class="border-b border-zinc-800 pb-3">
            <div
              class="flex flex-wrap items-center justify-between sm:flex-nowrap gap-4"
            >
              <div>
                <h3
                  class="text-base font-semibold font-display leading-6 text-zinc-100"
                >
                  {{ $t("library.admin.game.redistributables") }}
                </h3>
                <p class="mt-1 text-sm text-zinc-400 max-w-lg">
                  {{ $t("library.admin.game.redistributablesDescription") }}
                </p>
              </div>
              <div class="flex-shrink-0">
                <button
                  type="button"
                  class="relative inline-flex items-center rounded-md bg-zinc-700 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-zinc-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-600"
                  @click="() => (showRedistributablesModal = true)"
                >
                  {{ $t("library.admin.game.addRedistributable") }}
                </button>
              </div>
            </div>
          </div>
          <div class="mt-3 space-y-2">
            <div
              v-if="gameRedistributables.length === 0"
              class="text-zinc-400 text-sm"
            >
              {{ $t("library.admin.game.noRedistributables") }}
            </div>
            <div
              v-for="redist in gameRedistributables"
              :key="redist.id"
              class="flex items-center justify-between py-2 px-3 bg-zinc-950/30 ring-1 ring-zinc-800 rounded-md"
            >
              <div class="flex flex-col">
                <span class="text-sm font-medium text-zinc-100">
                  {{ redist.name }}
                </span>
                <span class="text-xs text-zinc-400">
                  {{ redist.version }} · {{ redist.publisher }}
                </span>
              </div>
              <div class="flex items-center gap-x-2">
                <span
                  :class="[
                    redist.required
                      ? 'bg-red-900 text-red-100'
                      : 'bg-zinc-800 text-zinc-300',
                    'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                  ]"
                >
                  {{
                    redist.required
                      ? $t("library.admin.game.requiredRedistributable")
                      : $t("library.admin.game.optionalRedistributable")
                  }}
                </span>
                <button
                  type="button"
                  class="text-red-400 hover:text-red-300 text-sm"
                  @click="() => removeGameRedistributable(redist.id)"
                >
                  {{ $t("library.admin.game.removeRedistributable") }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <ModalUploadFile
      v-model="showUploadModal"
      :options="{ id: game.id }"
      accept="image/*"
      endpoint="/api/v1/admin/game/image"
      :multiple="true"
      @upload="(result: GameModel) => uploadAfterImageUpload(result)"
    />
    <ModalTemplate v-model="showProviderImagesModal">
      <template #default>
        <div class="p-4">
          <div
            v-if="providerImagesLoading"
            class="text-zinc-400 text-center py-8"
          >
            {{ $t("loading") }}
          </div>
          <div
            v-else-if="providerImages.length === 0"
            class="text-zinc-400 text-center py-8"
          >
            {{ $t("library.admin.game.noProviderImages") }}
          </div>
          <div
            v-else
            class="grid grid-cols-2 grid-flow-dense gap-4 max-h-[70vh] overflow-y-auto"
          >
            <div
              v-for="(image, imageIdx) in providerImages"
              :key="imageIdx"
              class="group relative flex items-center bg-zinc-950/30"
            >
              <img
                :src="image.thumbnailUrl ?? image.url"
                class="w-full h-auto"
              />
              <div
                class="transition-all lg:opacity-0 lg:group-hover:opacity-100 absolute inset-0 flex flex-col items-center justify-center gap-y-2 bg-zinc-950/50"
              >
                <span
                  class="inline-flex items-center rounded-full bg-zinc-800 px-2 py-0.5 text-xs font-medium text-zinc-300"
                >
                  {{ image.type }}
                </span>
                <button
                  type="button"
                  :disabled="importingImageIdx === imageIdx"
                  class="inline-flex items-center gap-x-1.5 rounded-md bg-blue-600 px-1.5 py-0.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 transition-all duration-200 hover:scale-105 hover:shadow-lg hover:shadow-blue-500/25 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
                  @click="() => importProviderImage(image, imageIdx)"
                >
                  {{ $t("import") }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </template>
      <template #buttons>
        <button
          type="button"
          class="mt-3 inline-flex w-full justify-center rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-zinc-100 shadow-sm ring-1 ring-inset ring-zinc-700 hover:bg-zinc-950 transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 sm:mt-0 sm:w-auto"
          @click="showProviderImagesModal = false"
        >
          {{ $t("common.close") }}
        </button>
      </template>
    </ModalTemplate>
    <ModalTemplate v-model="showRedistributablesModal">
      <template #default>
        <div class="p-4 space-y-3">
          <div
            v-if="availableRedistributables.length === 0"
            class="text-zinc-400 text-center py-4"
          >
            {{ $t("library.admin.redistributables.empty") }}
          </div>
          <div
            v-for="redist in availableRedistributables"
            :key="redist.id"
            class="flex items-center justify-between py-3 px-4 bg-zinc-950 ring-1 ring-zinc-800 rounded-md"
          >
            <div class="flex flex-col">
              <span class="text-sm font-medium text-zinc-100">
                {{ redist.name }}
              </span>
              <span class="text-xs text-zinc-400">
                {{ redist.version }} · {{ redist.publisher }}
              </span>
            </div>
            <button
              type="button"
              class="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-500"
              @click="() => addGameRedistributable(redist.id)"
            >
              {{ $t("add") }}
            </button>
          </div>
        </div>
      </template>
      <template #buttons>
        <button
          type="button"
          class="mt-3 inline-flex w-full justify-center rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-zinc-100 shadow-sm ring-1 ring-inset ring-zinc-700 hover:bg-zinc-950 transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 sm:mt-0 sm:w-auto"
          @click="showRedistributablesModal = false"
        >
          {{ $t("common.close") }}
        </button>
      </template>
    </ModalTemplate>
    <ModalTemplate
      :model-value="showAddCarouselModal"
      @update:model-value="setCarouselModalOpen"
    >
      <template #default>
        <div
          class="grid grid-cols-2 grid-flow-dense gap-4 max-h-[70vh] overflow-y-auto p-4"
        >
          <label
            v-for="image in validAddCarouselImages"
            :key="image"
            class="group relative flex cursor-pointer items-center bg-zinc-950/30"
            :class="{
              'ring-2 ring-blue-500': selectedCarouselImages.has(image),
            }"
          >
            <input
              type="checkbox"
              class="absolute left-2 top-2 z-10 size-5 rounded border-zinc-600 bg-zinc-950 text-blue-600 focus:ring-blue-600"
              :checked="selectedCarouselImages.has(image)"
              :disabled="carouselSaving"
              :aria-label="image"
              @change="toggleCarouselImage(image)"
            />
            <img :src="useObject(image)" :alt="image" class="w-full h-auto" />
          </label>
          <div
            v-if="validAddCarouselImages.length == 0"
            class="text-zinc-400 col-span-2"
          >
            {{ $t("library.admin.game.addCarouselNoImages") }}
          </div>
        </div>
      </template>
      <template #buttons>
        <button
          type="button"
          class="mt-3 inline-flex w-full justify-center rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50 sm:mt-0 sm:w-auto"
          :disabled="carouselSaving || selectedCarouselImages.size === 0"
          @click="addSelectedImagesToCarousel"
        >
          {{
            carouselSaving
              ? $t("library.admin.game.addingCarousel")
              : $t("library.admin.game.addSelectedCarousel", {
                  count: selectedCarouselImages.size,
                })
          }}
        </button>
        <button
          ref="cancelButtonRef"
          type="button"
          class="mt-3 inline-flex w-full justify-center rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-zinc-100 shadow-sm ring-1 ring-inset ring-zinc-700 hover:bg-zinc-950 disabled:opacity-50 transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 sm:mt-0 sm:w-auto"
          :disabled="carouselSaving"
          @click="setCarouselModalOpen(false)"
        >
          {{ $t("common.close") }}
        </button>
      </template>
    </ModalTemplate>
    <ModalTemplate v-model="showAddImageDescriptionModal">
      <template #default>
        <div class="grid grid-cols-2 grid-flow-dense gap-4">
          <div
            v-for="(image, imageIdx) in game.mImageLibraryObjectIds"
            :key="imageIdx"
            class="group relative flex items-center bg-zinc-950/30"
          >
            <img :src="useObject(image)" class="w-full h-auto" />
            <div
              class="transition-all lg:opacity-0 lg:group-hover:opacity-100 absolute inset-0 flex flex-col items-center justify-center gap-y-2 bg-zinc-950/50"
            >
              <button
                type="button"
                class="inline-flex items-center gap-x-1.5 rounded-md bg-blue-600 px-1.5 py-0.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 transition-all duration-200 hover:scale-105 hover:shadow-lg hover:shadow-blue-500/25 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                @click="() => insertImageAtCursor(image)"
              >
                {{ $t("common.insert") }}
              </button>
            </div>
          </div>
          <div
            v-if="game.mImageLibraryObjectIds.length == 0"
            class="text-zinc-400 col-span-2"
          >
            {{ $t("library.admin.game.addDescriptionNoImages") }}
          </div>
        </div>
      </template>
      <template #buttons>
        <button
          ref="cancelButtonRef"
          type="button"
          class="mt-3 inline-flex w-full justify-center rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-zinc-100 shadow-sm ring-1 ring-inset ring-zinc-700 hover:bg-zinc-950 transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 sm:mt-0 sm:w-auto"
          @click="showAddImageDescriptionModal = false"
        >
          {{ $t("cancel") }}
        </button>
      </template>
    </ModalTemplate>
    <ModalTemplate v-model="showEditCoreMetadata">
      <template #default>
        <div class="flex flex-col lg:flex-row gap-6">
          <!-- icon upload div -->
          <div class="flex flex-col items-center gap-4">
            <img :src="coreMetadataIconUrl" class="size-24 aspect-square" />
            <label for="file-upload">
              <span
                type="button"
                class="cursor-pointer relative inline-flex items-center rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                {{ $t("upload") }}
              </span>
              <input
                id="file-upload"
                accept="image/*"
                class="hidden"
                type="file"
                @change="(e: Event) => coreMetadataUploadFiles(e as any)"
              />
            </label>
          </div>
          <!-- edit title -->
          <div class="flex flex-col gap-y-4 grow">
            <div>
              <label
                for="name"
                class="block text-sm/6 font-medium text-zinc-100"
                >{{ $t("library.admin.game.editGameName") }}</label
              >
              <div class="mt-2">
                <input
                  id="name"
                  v-model="coreMetadataName"
                  type="text"
                  name="name"
                  class="block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
                />
              </div>
            </div>
            <div>
              <label
                for="edition"
                class="block text-sm/6 font-medium text-zinc-100"
                >{{ $t("library.admin.game.editGameEdition") }}</label
              >
              <div class="mt-2">
                <input
                  id="edition"
                  v-model="coreMetadataEdition"
                  type="text"
                  name="edition"
                  :placeholder="$t('library.admin.game.editionPlaceholder')"
                  class="block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
                />
              </div>
            </div>
            <div>
              <label
                for="description"
                class="block text-sm/6 font-medium text-zinc-100"
                >{{ $t("library.admin.game.editGameDescription") }}</label
              >
              <div class="mt-2">
                <input
                  id="description"
                  v-model="coreMetadataDescription"
                  type="text"
                  name="description"
                  class="block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
                />
              </div>
            </div>
          </div>
        </div>
      </template>
      <template #buttons>
        <LoadingButton
          type="button"
          :loading="coreMetadataLoading"
          :class="['inline-flex w-full shadow-sm sm:ml-3 sm:w-auto']"
          @click="() => coreMetadataUpdate_wrapper()"
        >
          {{ $t("common.save") }}
        </LoadingButton>
        <button
          ref="cancelButtonRef"
          type="button"
          class="mt-3 inline-flex w-full justify-center rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-zinc-100 shadow-sm ring-1 ring-inset ring-zinc-700 hover:bg-zinc-950 transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 sm:mt-0 sm:w-auto"
          @click="showEditCoreMetadata = false"
        >
          {{ $t("cancel") }}
        </button>
      </template>
    </ModalTemplate>
  </div>
</template>

<script setup lang="ts">
import type { GameModel } from "~/prisma/client/models";
import { AgeRatingOrganization } from "~/prisma/client/enums";
import { getAvailableRatings } from "~/utils/ageRatings";
import { mergeCarouselImages, toggleCarouselSelection } from "~/utils/carousel";
import {
  getMarkdownHotkey,
  markdownLinkFromPaste,
  wrapMarkdownSelection,
  type MarkdownFormat,
} from "~/utils/markdownEditor";
import { micromark } from "micromark";
import {
  CheckIcon,
  DocumentIcon,
  PencilIcon,
  PhotoIcon,
} from "@heroicons/vue/24/solid";
import type { SerializeObject } from "nitropack";
import type { H3Error } from "h3";
import type { AdminFetchGameType } from "~/server/api/v1/admin/game/[id]/index.get";

const showUploadModal = ref(false);
const showAddCarouselModal = ref(false);
const showAddImageDescriptionModal = ref(false);
const showEditCoreMetadata = ref(false);
const showProviderImagesModal = ref(false);
const showRedistributablesModal = ref(false);
const providerImages = ref<
  Array<{
    url: string;
    thumbnailUrl?: string;
    type: string;
    width?: number;
    height?: number;
  }>
>([]);
const providerImagesLoading = ref(false);
const importingImageIdx = ref<number | null>(null);
const mobileShowFinalDescription = ref(true);

interface GameRedistributableItem {
  id: string;
  name: string;
  version: string;
  publisher: string;
  required: boolean;
}

const gameRedistributables = ref<GameRedistributableItem[]>([]);
const availableRedistributables = ref<
  Array<{ id: string; name: string; version: string; publisher: string }>
>([]);

const game = defineModel<SerializeObject<AdminFetchGameType>>({
  required: true,
});
if (!game.value)
  throw createError({
    statusCode: 500,
    statusMessage: "Game not provided to editor component",
  });

const currentTags = ref<{ [key: string]: boolean }>(
  Object.fromEntries(game.value.tags.map((e) => [e.id, true])),
);
const rawTags = await $headwaterFetch("/api/v1/admin/tags");
const tags = ref(
  rawTags.map((e) => ({ name: e.name, param: e.id }) satisfies StoreSortOption),
);

watch(
  currentTags,
  async (v) => {
    await $headwaterFetch(`/api/v1/admin/game/:id/tags`, {
      method: "PATCH",
      params: {
        id: game.value.id,
      },
      body: {
        tags: Object.entries(v)
          .filter((v) => v[1])
          .map((v) => v[0]),
      },
      failTitle: "Failed to update game tags",
    });
  },
  { deep: true },
);

const allOrganizations = Object.values(AgeRatingOrganization);
const ageRatings = ref(
  (game.value.ageRatings ?? []).map((ar) => ({
    organization: ar.organization,
    rating: ar.rating,
  })),
);
const showAddAgeRating = ref(false);
const newAgeRatingOrg = ref("");
const newAgeRatingValue = ref("");

const availableOrganizations = computed(() =>
  allOrganizations.filter(
    (org) => !ageRatings.value.some((ar) => ar.organization === org),
  ),
);

const newAgeRatingOrgValues = computed(() =>
  newAgeRatingOrg.value
    ? getAvailableRatings(newAgeRatingOrg.value as AgeRatingOrganization)
    : [],
);

watch(newAgeRatingOrg, () => {
  newAgeRatingValue.value = "";
});

async function saveAgeRatings() {
  await $headwaterFetch(`/api/v1/admin/game/:id/age-ratings`, {
    method: "PATCH",
    params: { id: game.value.id },
    body: { ageRatings: ageRatings.value },
    failTitle: "Failed to update age ratings",
  });
}

async function addAgeRating() {
  if (!newAgeRatingOrg.value || !newAgeRatingValue.value) return;
  ageRatings.value.push({
    organization: newAgeRatingOrg.value as AgeRatingOrganization,
    rating: newAgeRatingValue.value,
  });
  newAgeRatingOrg.value = "";
  newAgeRatingValue.value = "";
  showAddAgeRating.value = false;
  await saveAgeRatings();
}

async function removeAgeRating(index: number) {
  ageRatings.value.splice(index, 1);
  await saveAgeRatings();
}

const releaseDate = ref(
  game.value.mReleased
    ? new Date(game.value.mReleased).toISOString().substring(0, 10)
    : "",
);

watch(releaseDate, async (newDate) => {
  const body: PatchGameBody = {};

  if (newDate) {
    const parsed = new Date(newDate);
    if (!isNaN(parsed.getTime())) {
      body.mReleased = parsed;
    }
  }

  await $headwaterFetch(`/api/v1/admin/game/:id`, {
    method: "PATCH",
    params: {
      id: game.value.id,
    },
    body,
    failTitle: "Failed to update release date",
  });
});

const { t } = useI18n();

// I don't know why I split these fields off.
const coreMetadataName = ref(game.value.mName);
const coreMetadataEdition = ref(game.value.mEdition ?? "");
const coreMetadataDescription = ref(game.value.mShortDescription);

const coreMetadataIconUrl = ref(useObject(game.value.mIconObjectId));
const coreMetadataIconFileUpload = ref<FileList | undefined>();
const coreMetadataLoading = ref(false);

function coreMetadataUploadFiles(e: InputEvent) {
  if (coreMetadataIconUrl.value.startsWith("blob")) {
    URL.revokeObjectURL(coreMetadataIconUrl.value);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  coreMetadataIconFileUpload.value = (e.target as any)?.files;
  const file = coreMetadataIconFileUpload.value?.item(0);
  if (!file) {
    createModal(
      ModalType.Notification,
      {
        title: t("errors.upload.title"),
        description: t("errors.upload.description", [t("errors.unknown")]),
        buttonText: t("common.close"),
      },
      (e, c) => c(),
    );
    return;
  }
  const objectUrl = URL.createObjectURL(file);
  coreMetadataIconUrl.value = objectUrl;
}
async function coreMetadataUpdate() {
  const formData = new FormData();

  const newIcon = coreMetadataIconFileUpload.value?.item(0);
  if (newIcon) {
    formData.append("icon", newIcon);
  }

  formData.append("name", coreMetadataName.value);
  formData.append("edition", coreMetadataEdition.value);
  formData.append("description", coreMetadataDescription.value);

  const result = await $headwaterFetch(
    `/api/v1/admin/game/${game.value.id}/metadata`,
    {
      method: "POST",
      body: formData,
    },
  );
  return result;
}

function coreMetadataUpdate_wrapper() {
  coreMetadataLoading.value = true;
  coreMetadataUpdate()
    .catch((e) => {
      createModal(
        ModalType.Notification,
        {
          title: t("errors.game.metadata.title"),
          description: t("errors.game.metadata.description", [
            (e as H3Error)?.statusMessage ?? t("errors.unknown"),
          ]),
          buttonText: t("common.close"),
        },
        (e, c) => c(),
      );
    })
    .then((newGame) => {
      if (!newGame) return;
      Object.assign(game.value, newGame);
      coreMetadataIconUrl.value = useObject(newGame.mIconObjectId);
    })
    .finally(() => {
      coreMetadataLoading.value = false;
      showEditCoreMetadata.value = false;
    });
}

const descriptionHTML = computed(() =>
  micromark(game.value?.mDescription ?? ""),
);
const descriptionEditor = ref<HTMLTextAreaElement | undefined>();
const descriptionMarkdownShortcuts = {
  bold: {
    prefix: "**",
    suffix: "**",
    placeholder: t("editor.boldPlaceholder"),
  },
  italic: {
    prefix: "_",
    suffix: "_",
    placeholder: t("editor.italicPlaceholder"),
  },
  link: {
    prefix: "[",
    suffix: "](url)",
    placeholder: t("editor.linkPlaceholder"),
  },
} satisfies Record<
  MarkdownFormat,
  { prefix: string; suffix: string; placeholder: string }
>;

function applyDescriptionMarkdown(format: MarkdownFormat) {
  const textarea = descriptionEditor.value;
  if (!textarea || !game.value) return;

  const shortcut = descriptionMarkdownShortcuts[format];
  const edit = wrapMarkdownSelection(
    textarea.value,
    textarea.selectionStart,
    textarea.selectionEnd,
    shortcut.prefix,
    shortcut.suffix,
    shortcut.placeholder,
  );
  game.value.mDescription = edit.text;

  nextTick(() => {
    textarea.focus();
    textarea.setSelectionRange(edit.selectionStart, edit.selectionEnd);
  });
}

function handleDescriptionKeydown(e: KeyboardEvent) {
  const format = getMarkdownHotkey(e);
  if (!format) return;

  e.preventDefault();
  applyDescriptionMarkdown(format);
}

function handleDescriptionPaste(e: ClipboardEvent) {
  const textarea = descriptionEditor.value;
  const clipboard = e.clipboardData?.getData("text");
  if (!textarea || !game.value || !clipboard) return;

  const edit = markdownLinkFromPaste(
    textarea.value,
    textarea.selectionStart,
    textarea.selectionEnd,
    clipboard,
  );
  if (!edit) return;

  e.preventDefault();
  game.value.mDescription = edit.text;
  nextTick(() => {
    textarea.focus();
    textarea.setSelectionRange(edit.selectionStart, edit.selectionEnd);
  });
}

// 0 is not loading
// 1 is waiting for stop
// 2 is loading
enum DescriptionSavingState {
  NotLoading,
  Waiting,
  Loading,
}
const descriptionSaving = ref<DescriptionSavingState>(
  DescriptionSavingState.NotLoading,
);

let savingTimeout: undefined | NodeJS.Timeout;

type PatchGameBody = Partial<GameModel>;

watch(descriptionHTML, (_v) => {
  descriptionSaving.value = DescriptionSavingState.Waiting;
  if (savingTimeout) clearTimeout(savingTimeout);
  savingTimeout = setTimeout(async () => {
    try {
      descriptionSaving.value = DescriptionSavingState.Loading;
      await $headwaterFetch(`/api/v1/admin/game/:id`, {
        method: "PATCH",
        params: {
          id: game.value.id,
        },
        body: {
          mDescription: game.value.mDescription,
        } satisfies PatchGameBody,
      });
      descriptionSaving.value = DescriptionSavingState.NotLoading;
    } catch (e) {
      createModal(
        ModalType.Notification,
        {
          title: t("errors.game.description.title"),
          description: t("errors.game.description.description", [
            (e as H3Error)?.statusMessage ?? t("errors.unknown"),
          ]),
          buttonText: t("common.close"),
        },
        (e, c) => c(),
      );
    }
  }, 1500);
});

const validAddCarouselImages = computed(() =>
  game.value.mImageLibraryObjectIds.filter(
    (e) => !game.value.mImageCarouselObjectIds.includes(e),
  ),
);
const selectedCarouselImages = ref<Set<string>>(new Set());
const carouselSaving = ref(false);

function setCarouselModalOpen(open: boolean | undefined) {
  if (carouselSaving.value) return;
  showAddCarouselModal.value = open ?? false;
  selectedCarouselImages.value = new Set();
}

function toggleCarouselImage(id: string) {
  if (carouselSaving.value) return;
  selectedCarouselImages.value = toggleCarouselSelection(
    selectedCarouselImages.value,
    id,
  );
}

function insertImageAtCursor(id: string) {
  showAddImageDescriptionModal.value = false;
  if (!descriptionEditor.value || !game.value) return;
  const insertPosition = descriptionEditor.value.selectionStart;
  const text = `![](/api/v1/object/${id})`;
  game.value.mDescription = `${game.value.mDescription.slice(
    0,
    insertPosition,
  )}${text}${game.value.mDescription.slice(insertPosition)}`;
}

async function updateBannerImage(id: string) {
  try {
    if (game.value.mBannerObjectId == id) return;
    const { mBannerObjectId } = await $headwaterFetch(
      `/api/v1/admin/game/:id`,
      {
        method: "PATCH",
        params: {
          id: game.value.id,
        },
        body: {
          mBannerObjectId: id,
        } satisfies PatchGameBody,
      },
    );
    game.value.mBannerObjectId = mBannerObjectId;
  } catch (e) {
    createModal(
      ModalType.Notification,
      {
        title: t("errors.game.banner.title"),
        description: t("errors.game.banner.description", [
          (e as H3Error)?.statusMessage ?? t("errors.unknown"),
        ]),
        buttonText: t("common.close"),
      },
      (e, c) => c(),
    );
  }
}

async function updateCoverImage(id: string) {
  try {
    if (game.value.mCoverObjectId == id) return;
    const { mCoverObjectId } = await $headwaterFetch(`/api/v1/admin/game/:id`, {
      method: "PATCH",
      params: {
        id: game.value.id,
      },
      body: {
        mCoverObjectId: id,
      } satisfies PatchGameBody,
    });
    game.value.mCoverObjectId = mCoverObjectId;
  } catch (e) {
    createModal(
      ModalType.Notification,
      {
        title: t("errors.game.cover.title"),
        description: t("errors.game.cover.description", [
          (e as H3Error)?.statusMessage ?? t("errors.unknown"),
        ]),
        buttonText: t("common.close"),
      },
      (e, c) => c(),
    );
  }
}

async function deleteImage(id: string) {
  try {
    const { mBannerObjectId, mImageLibraryObjectIds } = await $headwaterFetch(
      "/api/v1/admin/game/image",
      {
        method: "DELETE",
        body: {
          gameId: game.value.id,
          imageId: id,
        },
      },
    );
    game.value.mImageLibraryObjectIds = mImageLibraryObjectIds;
    game.value.mBannerObjectId = mBannerObjectId;
  } catch (e) {
    createModal(
      ModalType.Notification,
      {
        title: t("errors.game.deleteImage.title"),
        description: t("errors.game.deleteImage.description", [
          (e as H3Error)?.statusMessage ?? t("errors.unknown"),
        ]),
        buttonText: t("common.close"),
      },
      (e, c) => c(),
    );
  }
}

async function uploadAfterImageUpload(result: GameModel) {
  if (!game.value) return;
  game.value.mImageLibraryObjectIds = result.mImageLibraryObjectIds;
}

async function openProviderImagesModal() {
  if (!game.value) return;
  showProviderImagesModal.value = true;
  providerImagesLoading.value = true;
  providerImages.value = [];

  try {
    const result = await $headwaterFetch<
      Array<{
        url: string;
        thumbnailUrl?: string;
        type: string;
        width?: number;
        height?: number;
      }>
    >(`/api/v1/admin/game/:id/provider-images`, {
      params: { id: game.value.id },
    });
    providerImages.value = Array.isArray(result)
      ? result
      : ((result as unknown as { images: typeof providerImages.value })
          .images ?? []);
  } catch (e) {
    createModal(
      ModalType.Notification,
      {
        title: t("errors.game.providerImages.title"),
        description: t("errors.game.providerImages.description", [
          (e as H3Error)?.statusMessage ?? t("errors.unknown"),
        ]),
        buttonText: t("common.close"),
      },
      (e, c) => c(),
    );
    showProviderImagesModal.value = false;
  } finally {
    providerImagesLoading.value = false;
  }
}

async function importProviderImage(
  image: { url: string; type: string },
  index: number,
) {
  if (!game.value) return;
  importingImageIdx.value = index;

  try {
    const result = await $headwaterFetch<GameModel>(
      `/api/v1/admin/game/:id/provider-images`,
      {
        method: "POST",
        params: { id: game.value.id },
        body: {
          url: image.url,
          type: image.type,
        },
      },
    );
    game.value.mImageLibraryObjectIds = result.mImageLibraryObjectIds;
    showProviderImagesModal.value = false;
  } catch (e) {
    createModal(
      ModalType.Notification,
      {
        title: t("errors.game.importProviderImage.title"),
        description: t("errors.game.importProviderImage.description", [
          (e as H3Error)?.statusMessage ?? t("errors.unknown"),
        ]),
        buttonText: t("common.close"),
      },
      (e, c) => c(),
    );
  } finally {
    importingImageIdx.value = null;
  }
}

// Fetch game's redistributables on mount
gameRedistributables.value = await $headwaterFetch<
  Array<{
    id: string;
    name: string;
    version: string;
    publisher: string;
    required: boolean;
  }>
>(`/api/v1/admin/game/:id/redistributables`, {
  params: { id: game.value.id },
});

watch(showRedistributablesModal, async (open) => {
  if (!open || !game.value) return;
  availableRedistributables.value = await $headwaterFetch<
    Array<{ id: string; name: string; version: string; publisher: string }>
  >("/api/v1/admin/redistributables");
});

async function addGameRedistributable(redistributableId: string) {
  if (!game.value) return;
  const updated = await $headwaterFetch<
    Array<{
      id: string;
      name: string;
      version: string;
      publisher: string;
      required: boolean;
    }>
  >(`/api/v1/admin/game/:id/redistributables`, {
    method: "PUT",
    params: { id: game.value.id },
    body: {
      redistributables: [
        ...gameRedistributables.value.map((r) => ({
          redistributableId: r.id,
          required: r.required,
        })),
        { redistributableId, required: true },
      ],
    },
  });
  gameRedistributables.value = updated;
  showRedistributablesModal.value = false;
}

async function removeGameRedistributable(redistributableId: string) {
  if (!game.value) return;
  const updated = await $headwaterFetch<
    Array<{
      id: string;
      name: string;
      version: string;
      publisher: string;
      required: boolean;
    }>
  >(`/api/v1/admin/game/:id/redistributables`, {
    method: "PUT",
    params: { id: game.value.id },
    body: {
      redistributables: gameRedistributables.value
        .filter((r) => r.id !== redistributableId)
        .map((r) => ({
          redistributableId: r.id,
          required: r.required,
        })),
    },
  });
  gameRedistributables.value = updated;
}

async function addSelectedImagesToCarousel() {
  if (
    !game.value ||
    carouselSaving.value ||
    selectedCarouselImages.value.size === 0
  ) {
    return;
  }

  carouselSaving.value = true;
  const updated = mergeCarouselImages(
    game.value.mImageCarouselObjectIds,
    game.value.mImageLibraryObjectIds,
    selectedCarouselImages.value,
  );

  try {
    const saved = await updateImageCarousel(updated);
    if (!saved) return;

    game.value.mImageCarouselObjectIds = updated;
    selectedCarouselImages.value = new Set();
    showAddCarouselModal.value = false;
  } finally {
    carouselSaving.value = false;
  }
}

function removeImageFromCarousel(id: string) {
  const imageIndex = game.value.mImageCarouselObjectIds.findIndex(
    (e) => e == id,
  );
  game.value.mImageCarouselObjectIds.splice(imageIndex, 1);
  updateImageCarousel();
}

async function updateImageCarousel(
  images = game.value.mImageCarouselObjectIds,
) {
  try {
    await $headwaterFetch(`/api/v1/admin/game/:id`, {
      method: "PATCH",
      params: {
        id: game.value.id,
      },
      body: {
        mImageCarouselObjectIds: images,
      } satisfies PatchGameBody,
    });
    return true;
  } catch (e) {
    createModal(
      ModalType.Notification,
      {
        title: t("errors.game.carousel.title"),
        description: t("errors.game.carousel.description", [
          (e as H3Error)?.statusMessage ?? t("errors.unknown"),
        ]),
        buttonText: t("common.close"),
      },
      (e, c) => c(),
    );
    return false;
  }
}

async function createTag(value: string): Promise<string> {
  const tag = await $headwaterFetch(`/api/v1/admin/tags`, {
    method: "POST",
    body: {
      name: value,
    },
  });
  tags.value.push({ name: tag.name, param: tag.id });
  return tag.id;
}
</script>

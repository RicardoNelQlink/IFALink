<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { mainMenu } from '../router/navigation'
import { useBrandingStore } from '../stores/branding'
import NotificationPanel from '../modules/notifications/NotificationPanel.vue'
import { useSessionStore } from '../stores/session'
import AccountMenu from './AccountMenu.vue'
import AppIcon from './AppIcon.vue'
import ThemeToggle from './ThemeToggle.vue'

/**
 * The sticky top banner: product mark, main menu, mode toggle, the notifications panel under the bell and account.
 * Below the collapse width (see the media query) the menu becomes a button that opens a panel.
 */
const emit = defineEmits<{ signOut: [] }>()

const branding = useBrandingStore()
const session = useSessionStore()
const route = useRoute()

/** Only the areas the user has a permission for (presentation only: the API enforces). */
const visibleMenu = computed(() => mainMenu.filter((item) => session.hasAnyPermission(item.permissions)))

const menuOpen = ref(false)
const menuButton = ref<HTMLButtonElement | null>(null)
const menuNav = ref<HTMLElement | null>(null)


const markText = computed(() => branding.productLabel.slice(0, 2).toUpperCase())
const logoDescription = computed(() => branding.name ?? branding.productLabel)

function closeMenu(returnFocus: boolean): void {
  menuOpen.value = false
  if (returnFocus) {
    void nextTick(() => menuButton.value?.focus())
  }
}

/** The menu's items come before the button in the page, so opening it moves focus to the first item: the next Tab goes through the menu. */
function toggleMenu(): void {
  menuOpen.value = !menuOpen.value
  if (menuOpen.value) {
    void nextTick(() => menuNav.value?.querySelector<HTMLElement>('a')?.focus())
  }
}

watch(
  () => route.fullPath,
  () => {
    menuOpen.value = false
  },
)
</script>

<template>
  <header
    class="banner"
    @keydown.esc="menuOpen && closeMenu(true)"
  >
    <div class="banner__inner">
      <RouterLink
        to="/"
        class="banner__brand"
      >
        <span class="banner__slot">
          <img
            v-if="branding.logoUrl !== null"
            class="banner__logo"
            :src="branding.logoUrl"
            :alt="logoDescription"
          >
          <span
            v-else
            class="banner__mark"
            aria-hidden="true"
          >{{ markText }}</span>
        </span>
        <span class="banner__titles">
          <span class="banner__name">{{ branding.productLabel }}</span>
          <span class="banner__subtitle">Unified Admin</span>
        </span>
      </RouterLink>

      <nav
        id="main-menu"
        ref="menuNav"
        class="banner__menu"
        :class="{ 'banner__menu--open': menuOpen }"
        aria-label="Main"
      >
        <ul class="banner__list">
          <li
            v-for="item in visibleMenu"
            :key="item.name"
          >
            <RouterLink
              :to="item.to"
              class="banner__link"
            >
              <AppIcon :name="item.icon" />
              {{ item.label }}
            </RouterLink>
          </li>
        </ul>
      </nav>

      <div class="banner__tools">
        <ThemeToggle />
        <NotificationPanel v-if="!session.isPlatform" />
        <AccountMenu
          :initials="session.initials"
          :display-name="session.displayName"
          :email="session.email"
          @sign-out="emit('signOut')"
        />
        <button
          ref="menuButton"
          type="button"
          class="banner__icon-button banner__menu-button"
          aria-controls="main-menu"
          :aria-expanded="menuOpen"
          :aria-label="menuOpen ? 'Close menu' : 'Open menu'"
          @click="toggleMenu"
        >
          <AppIcon :name="menuOpen ? 'close' : 'menu'" />
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.banner {
  position: sticky;
  top: 0;
  z-index: 100;
  background: var(--bg-nav);
  color: var(--text-on-nav);
}

.banner__inner {
  display: flex;
  gap: 1.25rem;
  align-items: center;
  min-height: var(--banner-height);
  padding: 0 1.5rem;
}

.banner a:focus-visible,
.banner button:focus-visible {
  outline-color: var(--text-on-nav);
}

.banner__brand {
  display: flex;
  flex: none;
  gap: 0.625rem;
  align-items: center;
  color: var(--text-on-nav);
  text-decoration: none;
}

/* ADR-0070: the brand area keeps one size for the mark and for the logo, so the logo arriving moves nothing after it. */
.banner__slot {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: flex-start;
  width: 8rem;
  height: 2rem;
}

.banner__mark {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: var(--radius-control);
  background: var(--accent-primary);
  color: var(--text-on-accent);
  font-size: 0.8125rem;
  font-weight: 700;
}

.banner__logo {
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: left;
}

.banner__titles {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}

.banner__name {
  font-weight: 700;
}

.banner__subtitle {
  color: var(--text-on-nav-muted);
  font-size: 0.75rem;
}

.banner__menu {
  flex: 1 1 auto;
  min-width: 0;
}

.banner__list {
  display: flex;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.banner__link {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  padding: 0.5rem 0.875rem;
  border-radius: var(--radius-pill);
  color: var(--text-on-nav);
  font-size: 0.875rem;
  text-decoration: none;
  white-space: nowrap;
}

.banner__link:hover,
.banner__link.router-link-active {
  background: var(--nav-active);
}

.banner__tools {
  display: flex;
  flex: none;
  gap: 0.75rem;
  align-items: center;
  margin-left: auto;
}

.banner__icon-button {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text-on-nav);
  cursor: pointer;
}

.banner__icon-button:hover {
  background: var(--nav-active);
}

.banner__menu-button {
  display: none;
}

@media (max-width: 85rem) {
  .banner__inner {
    gap: 0.75rem;
    padding: 0 1rem;
  }

  .banner__menu-button {
    display: grid;
  }

  .banner__menu {
    position: absolute;
    top: 100%;
    right: 0;
    left: 0;
    display: none;
    max-height: calc(100vh - var(--banner-height));
    overflow-y: auto;
    padding: 0.5rem 1rem 1rem;
    border-top: 1px solid var(--nav-active);
    background: var(--bg-nav);
  }

  .banner__menu--open {
    display: block;
  }

  .banner__list {
    flex-direction: column;
  }

  .banner__link {
    padding: 0.75rem 1rem;
    border-radius: var(--radius-control);
  }
}

@media (max-width: 30rem) {
  .banner__subtitle {
    display: none;
  }

  .banner__tools {
    gap: 0.25rem;
  }
}

/* At the narrowest widths the titles are hidden visually only: they stay the home link's accessible name, which the mark
   (aria-hidden) cannot give (UX-04). */
@media (max-width: 24rem) {
  .banner__titles {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    clip-path: inset(50%);
  }
}
</style>

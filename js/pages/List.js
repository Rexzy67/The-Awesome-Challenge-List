import { store } from "../main.js";
import { embed, getThumbnailFromId, getYoutubeIdFromUrl } from "../util.js";
import {
    DEFAULT_ENJOYMENT,
    enjoymentMultiplier,
    formatEnjoyment,
    score,
} from "../score.js";
import { fetchEditors, fetchList } from "../content.js";
import { ENJOYMENT_RULES, SUBMISSION_RULES } from "../site-meta.js";

import Spinner from "../components/Spinner.js";
import LevelAuthors from "../components/List/LevelAuthors.js";

const roleIconMap = {
    owner: "crown",
    admin: "user-gear",
    helper: "user-shield",
    dev: "code",
    trial: "user-lock",
};
const mainListLimit = 75;
const extendedListLimit = 150;

export default {
    components: { Spinner, LevelAuthors },
    template: `
        <main v-if="loading">
            <Spinner></Spinner>
        </main>
        <main v-else class="page-list">
            <div class="list-container">
                <form class="filters" @submit.prevent>
                    <label>
                        <span class="type-label-md">Search</span>
                        <input
                            v-model.trim="search"
                            type="search"
                            placeholder="Level, creator, verifier, ID"
                            aria-label="Search levels"
                        >
                    </label>
                    <label>
                        <span class="type-label-md">Rank</span>
                        <select v-model="rankFilter" aria-label="Filter by rank range">
                            <option value="all">All levels</option>
                            <option value="main">Main list</option>
                            <option value="extended">Extended list</option>
                            <option value="legacy">Legacy</option>
                        </select>
                    </label>
                    <label>
                        <span class="type-label-md">Sort</span>
                        <select v-model="sortBy" aria-label="Sort levels">
                            <option value="rank">Rank (#1 → last)</option>
                            <option value="enjoyment-desc">Enjoyment (High → Low)</option>
                            <option value="enjoyment-asc">Enjoyment (Low → High)</option>
                        </select>
                    </label>
                    <p class="type-label-md">{{ filteredList.length }} of {{ list.length }} shown</p>
                </form>
                <table class="list" v-if="filteredList.length > 0">
                    <tr v-for="item in filteredList" :key="item.path || item.index">
                        <td class="rank" :class="rankTier(item.index + 1)">
                            <p v-if="item.index + 1 <= extendedListLimit" class="type-label-lg">#{{ item.index + 1 }}</p>
                            <p v-else class="type-label-lg">Legacy</p>
                        </td>
                        <td class="level" :class="{ 'active': selected == item.index, 'error': !item.level }">
                            <button @click="selectLevel(item.index)" :disabled="!item.level">
                                <span class="level-row">
                                    <span class="type-label-lg">{{ item.level?.name || \`Error (\${item.err}.json)\` }}</span>
                                    <span
                                        v-if="item.level"
                                        class="enjoyment-badge"
                                        :class="enjoymentTier(item.level.enjoyment)"
                                        :title="\`Enjoyment rating: \${formatEnjoyment(item.level.enjoyment)}/100\`"
                                    >
                                        {{ formatEnjoyment(item.level.enjoyment) }}
                                    </span>
                                </span>
                            </button>
                        </td>
                    </tr>
                </table>
                <p class="no-results" v-else>No levels match this filter.</p>
            </div>
            <div class="level-container">
                <div class="level" v-if="level">
                    <div class="level-hero">
                        <div class="level-hero__top">
                            <span
                                class="rank-pill"
                                :class="rankTier(selected + 1)"
                            >
                                {{ selected + 1 <= extendedListLimit ? \`#\${selected + 1}\` : 'Legacy' }}
                            </span>
                            <span
                                class="enjoyment-badge"
                                :class="enjoymentTier(level.enjoyment)"
                            >
                                Enjoyment {{ formatEnjoyment(level.enjoyment) }}
                            </span>
                        </div>
                        <h1>{{ level.name }}</h1>
                        <LevelAuthors :author="level.author" :creators="level.creators" :verifier="level.verifier"></LevelAuthors>
                    </div>
                    <div class="video-actions" v-if="hasShowcase">
                        <button
                            type="button"
                            :class="{ active: videoMode === 'verification' }"
                            @click="setVideoMode('verification')"
                        >
                            Verification
                        </button>
                        <button
                            type="button"
                            :class="{ active: videoMode === 'showcase' }"
                            @click="setVideoMode('showcase')"
                        >
                            Showcase
                        </button>
                    </div>
                    <iframe
                        v-if="video && videoLoaded"
                        class="video"
                        id="videoframe"
                        :src="video"
                        :title="\`\${level.name} \${videoMode} video\`"
                        allow="autoplay; encrypted-media; picture-in-picture"
                        allowfullscreen
                    ></iframe>
                    <button
                        v-else-if="video"
                        type="button"
                        class="video video-facade"
                        @click="videoLoaded = true"
                        :aria-label="\`Play \${level.name} \${videoMode} video\`"
                    >
                        <img
                            :src="videoThumbnail"
                            :alt="\`\${level.name} \${videoMode} thumbnail\`"
                            decoding="async"
                            fetchpriority="high"
                        />
                        <span class="video-facade__play" aria-hidden="true"></span>
                        <span class="video-facade__label type-label-md">Play video</span>
                    </button>
                    <div v-else class="video-placeholder">
                        <p>Verification video coming soon.</p>
                    </div>
                    <ul class="stats">
                        <li>
                            <div class="type-title-sm">Points when completed</div>
                            <p>{{ score(selected + 1, 100, level.percentToQualify, level.enjoyment) }}</p>
                            <span class="stat-note type-label-md">{{ formatMultiplier(level.enjoyment) }} enjoyment</span>
                        </li>
                        <li>
                            <div class="type-title-sm">Enjoyment</div>
                            <p class="enjoyment-stat" :class="enjoymentTier(level.enjoyment)">{{ formatEnjoyment(level.enjoyment) }}/100</p>
                            <div class="enjoyment-meter" aria-hidden="true">
                                <span
                                    :class="enjoymentTier(level.enjoyment)"
                                    :style="{ width: \`\${Math.max(0, Math.min(100, level.enjoyment))}%\` }"
                                ></span>
                            </div>
                            <span class="stat-note type-label-md">{{ enjoymentBreakdown(level) }}</span>
                        </li>
                        <li>
                            <div class="type-title-sm">ID</div>
                            <p>{{ level.id }}</p>
                        </li>
                        <li>
                            <div class="type-title-sm">Password</div>
                            <p>{{ level.password || 'Free to Copy' }}</p>
                        </li>
                    </ul>
                    <section class="records-section">
                        <div class="records-header">
                            <h2>Records</h2>
                            <p v-if="selected + 1 <= mainListLimit"><strong>{{ level.percentToQualify }}%</strong> or better to qualify</p>
                            <p v-else-if="selected + 1 <= extendedListLimit"><strong>100%</strong> or better to qualify</p>
                            <p v-else>This level does not accept new records.</p>
                        </div>
                        <table class="records" v-if="level.records.length > 0">
                            <tr v-for="record in level.records" class="record">
                                <td class="percent">
                                    <p>{{ record.percent }}%</p>
                                </td>
                                <td class="user">
                                    <a :href="record.link" target="_blank" rel="noopener noreferrer" class="type-label-lg">{{ record.user }}</a>
                                </td>
                                <td class="enjoyment">
                                    <span
                                        class="enjoyment-badge"
                                        :class="enjoymentTier(record.enjoyment ?? defaultEnjoyment)"
                                        :title="record.enjoyment === null ? 'Defaulted to 50.0 (unrated)' : \`Enjoyment: \${formatEnjoyment(record.enjoyment)}/100\`"
                                    >
                                        {{ formatEnjoyment(record.enjoyment) }}<template v-if="record.enjoyment === null">*</template>
                                    </span>
                                </td>
                                <td class="mobile">
                                    <img v-if="record.mobile" :src="\`/assets/phone-landscape\${store.dark ? '-dark' : ''}.svg\`" alt="Mobile">
                                </td>
                                <td class="hz">
                                    <p>{{ record.hz }}Hz</p>
                                </td>
                            </tr>
                        </table>
                        <p class="records-empty" v-else>No accepted records yet.</p>
                    </section>
                </div>
                <div v-else class="level" style="height: 100%; justify-content: center; align-items: center;">
                    <p>(ノಠ益ಠ)ノ彡┻━┻</p>
                </div>
            </div>
            <div class="meta-container">
                <div class="meta">
                    <div class="errors" v-show="errors.length > 0">
                        <p class="error" v-for="error of errors">{{ error }}</p>
                    </div>
                    <section class="meta-card discord-widget" aria-labelledby="discord-widget-title">
                        <a
                            class="discord-widget__header"
                            href="https://discord.gg/bGdP4F2nKu"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <p class="type-label-md">Community</p>
                            <h3 id="discord-widget-title">TaCL Discord</h3>
                        </a>
                        <iframe
                            v-if="discordLoaded"
                            src="https://discord.com/widget?id=1533608076064718928&theme=dark"
                            title="TaCL Discord invite widget"
                            width="350"
                            height="500"
                            loading="lazy"
                            allowtransparency="true"
                            frameborder="0"
                            sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"
                        ></iframe>
                        <div v-else class="discord-widget__placeholder">
                            <p class="type-label-md">Load live server status and member count on demand.</p>
                            <button
                                type="button"
                                class="discord-widget__load type-label-md"
                                @click="discordLoaded = true"
                            >
                                Load Discord widget
                            </button>
                        </div>
                    </section>
                    <section class="meta-card" v-if="editors">
                        <h3>List Editors</h3>
                        <ol class="editors">
                            <li v-for="editor in editors">
                                <img :src="\`/assets/\${roleIcon(editor.role)}\${store.dark ? '-dark' : ''}.svg\`" :alt="\`\${editor.role} role\`">
                                <a v-if="editor.link" class="type-label-lg link" target="_blank" rel="noopener noreferrer" :href="editor.link">{{ editor.name }}</a>
                                <p v-else>{{ editor.name }}</p>
                            </li>
                        </ol>
                    </section>
                    <section class="meta-card">
                        <h3>Submission Requirements</h3>
                        <ul class="rules-list">
                            <li>Achieved without hacks (FPS bypass allowed up to {{ submissionRules.fpsLimit }}fps).</li>
                            <li>Achieved on the exact level ID listed on the site.</li>
                            <li>Include source audio or clicks/taps in the video.</li>
                            <li>Include a previous attempt and full death animation before completion (unless first attempt; Everyplay exempt).</li>
                            <li>Show hitting the endwall and the FULL Level Completion Screen.</li>
                            <li>No secret routes, bug routes, or easy modes.</li>
                            <li>All new runs require an enjoyment rating from {{ enjoymentRules.minScore }}–{{ enjoymentRules.maxScore }} (decimals with "." or ",", up to {{ enjoymentRules.maxDecimals }} decimal place). Unrated legacy scores default to {{ formatEnjoyment(defaultEnjoyment) }}.</li>
                            <li>Legacy levels accept records for {{ submissionRules.legacyGraceHours }} hours after falling off.</li>
                        </ul>
                    </section>
                    <div class="og">
                        <p class="type-label-md">Layout credit: <a href="https://tsl.pages.dev/" target="_blank" rel="noopener noreferrer">TheShittyList</a></p>
                    </div>
                </div>
            </div>
        </main>
    `,
    data: () => ({
        list: [],
        editors: [],
        loading: true,
        selected: 0,
        search: "",
        rankFilter: "all",
        sortBy: "rank",
        videoMode: "verification",
        videoLoaded: false,
        discordLoaded: false,
        errors: [],
        mainListLimit,
        extendedListLimit,
        roleIconMap,
        submissionRules: SUBMISSION_RULES,
        enjoymentRules: ENJOYMENT_RULES,
        defaultEnjoyment: DEFAULT_ENJOYMENT,
        store
    }),
    computed: {
        level() {
            return this.list[this.selected]?.[0] || null;
        },
        filteredList() {
            const query = this.search.toLowerCase();

            const filtered = this.list
                .map(([level, err], index) => ({ level, err, index, path: level?.path || err }))
                .filter(({ level, err, index }) => {
                    const rank = index + 1;
                    const matchesRank = this.rankFilter === "all"
                        || (this.rankFilter === "main" && rank <= mainListLimit)
                        || (this.rankFilter === "extended" && rank > mainListLimit && rank <= extendedListLimit)
                        || (this.rankFilter === "legacy" && rank > extendedListLimit);

                    if (!matchesRank) {
                        return false;
                    }

                    if (!query) {
                        return true;
                    }

                    if (!level) {
                        return err.toLowerCase().includes(query);
                    }

                    return [
                        level.name,
                        level.id,
                        level.author,
                        level.verifier,
                        ...(level.creators || []),
                    ].some((value) => String(value).toLowerCase().includes(query));
                });

            if (this.sortBy === "enjoyment-desc") {
                return [...filtered].sort((a, b) => {
                    const ea = a.level ? a.level.enjoyment : -1;
                    const eb = b.level ? b.level.enjoyment : -1;
                    return eb - ea || a.index - b.index;
                });
            }

            if (this.sortBy === "enjoyment-asc") {
                return [...filtered].sort((a, b) => {
                    const ea = a.level ? a.level.enjoyment : Infinity;
                    const eb = b.level ? b.level.enjoyment : Infinity;
                    return ea - eb || a.index - b.index;
                });
            }

            return filtered;
        },
        hasShowcase() {
            return Boolean(this.level?.showcase);
        },
        videoUrl() {
            return this.videoMode === "showcase" && this.hasShowcase
                ? this.level.showcase
                : this.level?.verification;
        },
        video() {
            return embed(this.videoUrl, this.videoLoaded);
        },
        videoThumbnail() {
            const id = getYoutubeIdFromUrl(this.videoUrl);
            return id ? getThumbnailFromId(id) : "";
        },
    },
    async mounted() {
        // Load list data and editors in parallel
        const [list, editors] = await Promise.all([
            fetchList(),
            fetchEditors(),
        ]);
        this.list = list || [];
        this.editors = editors;

        // Error handling
        if (!list) {
            this.errors = [
                "Failed to load list. Retry in a few minutes or notify list staff.",
            ];
        } else {
            this.errors.push(
                ...this.list
                    .filter(([_, err]) => err)
                    .map(([_, err]) => {
                        return `Failed to load level. (${err}.json)`;
                    })
            );
            if (!this.editors) {
                this.errors.push("Failed to load list editors.");
            }
        }

        this.loading = false;
    },
    methods: {
        embed,
        score,
        formatEnjoyment,
        enjoymentMultiplier,
        enjoymentTier(value) {
            const rating = Number(value);
            if (rating >= 70) {
                return "enjoyment-high";
            }
            if (rating < 40) {
                return "enjoyment-low";
            }
            return "enjoyment-mid";
        },
        rankTier(rank) {
            if (rank === 1) return "rank-gold";
            if (rank === 2) return "rank-silver";
            if (rank === 3) return "rank-bronze";
            return "";
        },
        formatMultiplier(value) {
            return `${enjoymentMultiplier(value).toFixed(2)}×`;
        },
        enjoymentBreakdown(level) {
            const details = level?.enjoymentDetails;
            if (!details) {
                return "Default 50.0";
            }

            const verifierLabel = `V ${formatEnjoyment(details.verifierScore)}${details.verifierDefaulted ? "*" : ""}`;
            if (details.completionistCount === 0) {
                return `${verifierLabel} · No completions`;
            }

            const compLabel = `C ${formatEnjoyment(details.completionistAverage)}${details.defaultedRecordCount > 0 ? "*" : ""} (${details.completionistCount})`;
            return `${verifierLabel} · ${compLabel}`;
        },
        selectLevel(index) {
            this.selected = index;
            this.videoMode = "verification";
            this.videoLoaded = false;
        },
        setVideoMode(mode) {
            if (this.videoMode !== mode) {
                this.videoMode = mode;
                this.videoLoaded = false;
            }
        },
        roleIcon(role) {
            return roleIconMap[role] || roleIconMap.helper;
        },
    },
};

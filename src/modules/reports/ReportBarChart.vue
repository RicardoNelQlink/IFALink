<script setup lang="ts">
import { BarChart } from 'echarts/charts'
import { GridComponent, LegendComponent } from 'echarts/components'
import { init, use, type EChartsType } from 'echarts/core'
import { SVGRenderer } from 'echarts/renderers'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useThemeStore } from '../../stores/theme'

/**
 * A bar chart of a report (ADR-0057 decision 16): Apache ECharts, the bar chart only, drawn as SVG. The colours are the
 * theme's tokens, read again when the theme changes. The chart is a picture of figures the screen also shows in a table,
 * so it is named for assistive technology and holds nothing a reader needs that the table lacks.
 */
export interface ChartSeries {
  name: string
  values: readonly number[]
  /** `primary` is the accent colour; `secondary` the quieter one beside it. */
  tone: 'primary' | 'secondary'
}

const props = defineProps<{ label: string; categories: readonly string[]; series: readonly ChartSeries[]; suffix?: string }>()

use([BarChart, GridComponent, LegendComponent, SVGRenderer])

const host = ref<HTMLElement | null>(null)
const theme = useThemeStore()
let chart: EChartsType | null = null

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

function draw(): void {
  if (chart === null) {
    return
  }
  const text = token('--text-secondary')
  const suffix = props.suffix ?? ''
  chart.setOption(
    {
      animation: false,
      color: props.series.map((item) => token(item.tone === 'primary' ? '--accent-primary' : '--border-strong')),
      grid: { left: 8, right: 8, top: 28, bottom: props.series.length > 1 ? 36 : 8, containLabel: true },
      legend: { show: props.series.length > 1, bottom: 0, textStyle: { color: text } },
      xAxis: { type: 'category', data: [...props.categories], axisTick: { show: false }, axisLine: { lineStyle: { color: token('--border-default') } }, axisLabel: { color: text } },
      yAxis: { type: 'value', show: false },
      series: props.series.map((item, index) => ({
        type: 'bar',
        name: item.name,
        data: [...item.values],
        barMaxWidth: 40,
        label: { show: index === 0, position: 'top', color: text, formatter: `{c}${suffix}` },
      })),
    },
    true,
  )
}

function resize(): void {
  chart?.resize()
}

onMounted(() => {
  if (host.value !== null) {
    chart = init(host.value, null, { renderer: 'svg' })
    draw()
    window.addEventListener('resize', resize)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
  chart?.dispose()
  chart = null
})

watch(() => [props.categories, props.series, props.suffix, theme.effective], draw, { deep: true, flush: 'post' })
</script>

<template>
  <div
    ref="host"
    class="report-chart"
    role="img"
    :aria-label="label"
  />
</template>

<style scoped>
.report-chart {
  width: 100%;
  height: 16rem;
}
</style>

import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ReportBarChart from './ReportBarChart.vue'

const chart = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() }

vi.mock('echarts/core', () => ({ init: vi.fn(() => chart), use: vi.fn() }))
vi.mock('echarts/charts', () => ({ BarChart: {} }))
vi.mock('echarts/components', () => ({ GridComponent: {}, LegendComponent: {} }))
vi.mock('echarts/renderers', () => ({ SVGRenderer: {} }))

interface DrawnOption {
  color: string[]
  legend: { show: boolean }
  xAxis: { data: string[] }
  series: { name: string; data: number[]; label: { show: boolean; formatter: string } }[]
}

function lastOption(): DrawnOption {
  return chart.setOption.mock.calls.at(-1)?.[0] as DrawnOption
}

describe('ReportBarChart', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    chart.setOption.mockClear()
    chart.resize.mockClear()
    chart.dispose.mockClear()
    document.documentElement.style.setProperty('--accent-primary', '#2f5aa8')
    document.documentElement.style.setProperty('--border-strong', '#c9d3e1')
  })

  function open(suffix?: string) {
    return mount(ReportBarChart, {
      props: {
        label: 'Bar chart of cases by category',
        categories: ['Existing', 'Increase'],
        series: [
          { name: 'Completed', values: [690, 58], tone: 'primary' },
          { name: 'Open', values: [36, 4], tone: 'secondary' },
        ],
        suffix,
      },
      attachTo: document.body,
    })
  }

  it('ADR0057_Chart_DrawsTheSeriesInTheThemeTokens_AndIsNamedForAssistiveTechnology', () => {
    const wrapper = open()

    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Bar chart of cases by category')
    const option = lastOption()
    expect(option.color).toEqual(['#2f5aa8', '#c9d3e1'])
    expect(option.xAxis.data).toEqual(['Existing', 'Increase'])
    expect(option.series.map((item) => [item.name, item.data])).toEqual([
      ['Completed', [690, 58]],
      ['Open', [36, 4]],
    ])
    expect(option.legend.show).toBe(true)
    wrapper.unmount()
  })

  it('Chart_FiguresChange_DrawsAgain_AndUnmountDisposes', async () => {
    const wrapper = open('%')
    expect(lastOption().series[0]?.label.formatter).toBe('{c}%')

    await wrapper.setProps({ categories: ['Quotes'], series: [{ name: 'Completed', values: [12], tone: 'primary' }] })

    expect(lastOption().xAxis.data).toEqual(['Quotes'])
    expect(lastOption().legend.show).toBe(false)
    window.dispatchEvent(new Event('resize'))
    expect(chart.resize).toHaveBeenCalled()
    wrapper.unmount()
    expect(chart.dispose).toHaveBeenCalledOnce()
  })
})

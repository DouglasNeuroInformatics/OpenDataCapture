import * as React from 'react';

import { useTheme, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { Theme } from '@douglasneuroinformatics/libui/hooks';
import {
  CartesianGrid,
  ErrorBar,
  Label,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import type { LegendPayload, LineProps } from 'recharts';
import type { ConditionalKeys } from 'type-fest';

import { useDateFormatters } from '@/hooks/useDateFormatters';

/** An array of arbitrary objects with data to graph  */

type LineGraphData = readonly { [key: string]: any }[];

/** Extract string keys from items in `T` where the value of `T[K]` extends `K` */
type ExtractValidKeys<T extends LineGraphData, K> = Extract<ConditionalKeys<T[number], K>, string>;

type LineGraphLine<T extends LineGraphData = { [key: string]: any }[]> = Pick<
  LineProps,
  'legendType' | 'stroke' | 'strokeDasharray' | 'strokeWidth' | 'type'
> & {
  err?: ExtractValidKeys<T, number>;
  name: string;
  val: ExtractValidKeys<T, number>;
};

const strokeColors = {
  dark: '#cbd5e1', // slate-300
  light: '#475569' // slate-600
};

const tooltipStyles: { [K in Theme]: React.CSSProperties } = {
  dark: {
    backgroundColor: '#0f172a', // slate-900
    borderColor: strokeColors.light,
    borderRadius: '2px'
  },
  light: {
    backgroundColor: '#f1f5f9', // slate-100
    borderColor: strokeColors.dark,
    borderRadius: '2px'
  }
};

const CHART_MARGIN = { bottom: 5, left: 15, right: 15, top: 5 };
const Y_AXIS_WIDTH = 40;

/**
 * Recharts keeps the tooltip inside the plot only while it is narrower than the plot: a wider one, as
 * a phone gets with two series and a full date, runs off the screen whichever side of the point it
 * opens on. So the tooltip is capped to the plot's width and its rows wrap instead.
 */
const TOOLTIP_WRAPPER_STYLE: React.CSSProperties = {
  maxWidth: `calc(100% - ${CHART_MARGIN.left + Y_AXIS_WIDTH + CHART_MARGIN.right}px)`
};

const LineGraphComponent = <const T extends LineGraphData>({
  data,
  lines,
  xAxis
}: {
  /** An array of objects, where each object represents one point on the x-axis */
  data: T;
  lines: LineGraphLine<T>[];
  xAxis?: {
    key?: ExtractValidKeys<T, number>; // unix time
    label?: string;
  };
}) => {
  const { resolvedLanguage } = useTranslation('libui');
  const { formatISODate, timeZone } = useDateFormatters();
  const [theme] = useTheme();

  const lineIndex = ({ dataKey }: Pick<LegendPayload, 'dataKey'>) => lines.findIndex(({ val }) => val === dataKey);

  return (
    <ResponsiveContainer height={400} width="100%">
      <LineChart data={[...data]} margin={CHART_MARGIN}>
        <CartesianGrid stroke="#64748b" strokeDasharray="5 5" />
        <XAxis
          axisLine={{ stroke: '#64748b' }}
          dataKey={xAxis?.key}
          domain={['auto', 'auto']}
          height={50}
          interval="preserveStartEnd"
          padding={{ left: 20, right: 20 }}
          stroke={strokeColors[theme]}
          tickFormatter={(time: number) => formatISODate(new Date(time))}
          tickLine={{ stroke: '#64748b' }}
          tickMargin={8}
          tickSize={8}
          type={'number'}
        >
          <Label fill={strokeColors[theme]} offset={0} position="insideBottom" value={xAxis?.label} />
        </XAxis>
        <YAxis
          axisLine={{ stroke: '#64748b' }}
          stroke={strokeColors[theme]}
          tickLine={{ stroke: '#64748b' }}
          tickMargin={5}
          tickSize={8}
          width={Y_AXIS_WIDTH}
        />
        <Tooltip
          contentStyle={{ ...tooltipStyles[theme], whiteSpace: 'normal' }}
          itemSorter={lineIndex}
          // recharts types every tooltip label as a ReactNode, but on this number axis it is the x value
          labelFormatter={(time) => {
            const date = new Date(Number(time));
            return new Intl.DateTimeFormat(resolvedLanguage, {
              dateStyle: 'full',
              timeStyle: 'long',
              timeZone
            }).format(date);
          }}
          labelStyle={{ color: strokeColors[theme], fontWeight: 500, whiteSpace: 'pre-wrap' }}
          wrapperStyle={TOOLTIP_WRAPPER_STYLE}
        />
        {lines.map(({ err, name, stroke, type, val, ...props }) => (
          <Line
            {...props}
            dataKey={val}
            key={val}
            name={name}
            stroke={stroke ?? strokeColors[theme]}
            type={type ?? 'linear'}
          >
            {err && <ErrorBar dataKey={err} stroke="#64748b" />}
          </Line>
        ))}
        <Legend itemSorter={lineIndex} wrapperStyle={{ paddingLeft: 40, paddingTop: 10 }} />
      </LineChart>
    </ResponsiveContainer>
  );
};

export const LineGraph = React.memo(LineGraphComponent) as typeof LineGraphComponent;

export type { LineGraphData, LineGraphLine };

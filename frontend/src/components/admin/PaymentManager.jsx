import { Action, Directory, Pending, useRecord } from './StaffPanel';
import { formatCurrency, formatDateTime } from '../../utils/format';
import Badge from '../ui/Badge';

export function PaymentSummary() {
  const record = useRecord('summary');
  if (!record.data) return <Pending record={record} />;
  const { failedRefunds, pendingRefunds, pendingEvents } = record.data;
  return <div className="grid gap-3 sm:grid-cols-3 mb-5">
    {[[failedRefunds, 'Failed refunds'], [pendingRefunds, 'Pending refunds'], [pendingEvents, 'Queued payment events']].map(([count, label]) =>
      <div key={label} className="card"><p className="text-sm text-gray-600">{label}</p>
        <strong className="text-3xl">{count}</strong></div>)}
  </div>;
}

export default function PaymentManager({ refunds }) {
  return <>
    <PaymentSummary />
    {refunds && <p className="mb-4 text-sm">Review captured charges against booking status and existing refunds. Only cancelled bookings with no outstanding or completed refund can be retried.</p>}
    <Directory resource="payments" title={refunds ? 'Refund review' : 'Payment orders'} params={{ refunds }}>
      {(order, reload) => <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3"><strong className="text-lg">{formatCurrency(order.amount)}</strong>
          <Badge status={order.status} /><span>Booking · {order.bookingStatus}</span>
          {order.review && <strong className="text-orange-800">Review required</strong>}</div>
        <p>Booking · {order.bookingId}</p>
        <p>Order · {order.gatewayOrderId || order.id}</p>
        {order.gatewayPaymentId && <p>Payment · {order.gatewayPaymentId}</p>}
        <p className="text-xs text-gray-600">Updated {formatDateTime(order.updatedAt)}</p>
        {order.refunds.map(row => <p key={row.id}>Refund · {formatCurrency(row.amount)} · {row.status} · {row.gatewayRefundId || row.id}</p>)}
        {order.retryEligible && <Action label="Retry refund" path={'refunds/' + order.id + '/retry'} complete={reload}
          description={'Request a full refund of ' + formatCurrency(order.amount) + ' to the original payment method for booking ' + order.bookingId + '. Check prior attempts before confirming.'} />}
      </div>}
    </Directory>
  </>;
}

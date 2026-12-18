# Agrochemical Sales Dashboard

A managing-director-level sales dashboard for a crop-protection (agrochemical) business, built and designed by **Yogendra Singh**.

It turns a plain sales register (one row per invoice line) into a clear picture of the business: where sales come from, which customers have gone quiet, where prices are slipping, what money is still due, and which invoices have errors. It ends with a takeaways page that says where to focus.

It runs entirely in the browser. There is no server, no sign-in and no build step.

**Live demo:** [yogendra1113.github.io/agro-sales-dashboard](https://yogendra1113.github.io/agro-sales-dashboard/)

> All data in this repository is **invented sample data** (made-up customers, products, salespeople and invoice numbers). It is not any company's real data.

![Overview](docs/screenshots/overview.png)

## Features

**11 views, one click apart**

- **Overview**: net sales, customers gone quiet, money lost to lower prices, money still to fall due, invoices with errors
- **Customers**: who buys most, who is growing, who has stopped ordering
- **Products & prices**: product mix, price changes against first-month rates, selling price against MRP
- **Regions**: interactive India map by state; click a state to filter
- **Sales team**: each salesperson's sales, customers and results
- **Orders & dispatch**: time from order to invoice to dispatch
- **Money due**: what is due, overdue and still to fall due
- **Returns**: credit notes by customer and product
- **Stock & GST**: batch shelf life, expiry and GST checks
- **Data quality**: 14 automatic checks on the register
- **Takeaways & focus**: plain-language conclusions and where to act

**Charts chosen for the question, not just bars**

India map, Sankey sales flow, treemaps, donuts, bubble chart, heatmap, trend lines and ranked bars. Every chart has hover details.

![Sales flow](docs/screenshots/sales-flow.png)

| Customer bubbles | Product heatmap |
|---|---|
| ![Customer bubbles](docs/screenshots/customer-bubbles.png) | ![Product heatmap](docs/screenshots/product-heatmap.png) |

**Built to be used, not just looked at**

- Filters for month, salesperson, category, state and customer, plus click-to-filter on any chart, and a Reset all button
- **Update data** tab: upload a monthly register as `.xlsx` or `.csv`; it is checked, previewed and merged by month
- 14 data checks: expired stock sold, dispatch before invoice, city in the wrong state, duplicate lines, price outliers, short shelf life, date order, GST rate, slow orders, due dates, billing gaps, salesperson gaps, payment terms and customer codes
- Download any table as CSV
- Light and dark mode, and a phone layout

| Takeaways | Dark mode | Phone |
|---|---|---|
| ![Takeaways](docs/screenshots/takeaways.png) | ![Dark mode](docs/screenshots/dark-mode.png) | ![Phone](docs/screenshots/phone.png) |

## How to run it

**On your computer:** download or clone this repository and open `index.html` in Chrome, Edge, Firefox or Safari. That's all.

**Host your own copy with GitHub Pages:** fork this repository, then in your fork go to **Settings → Pages**, set **Source** to *Deploy from a branch*, choose branch `main` and folder `/ (root)`, and save. After a minute or two the dashboard is live at `https://<your-github-username>.github.io/agro-sales-dashboard/`.

## Use your own sales register

1. Export your register with the same 30 columns as [`data/sample-sales-register.csv`](data/sample-sales-register.csv):
   `Entry Type, Customer Code, Customer Name, Invoice No, Invoice Date, Product code, Product Desc, Product Grp, Quantity, GST %, Due Date, Salesperson Name, UOM, Unit price, Despacth Date, Bill to Cust City, Bill to Cust State, Lot No., Mfg Date, Exp Date, Item Category name, Order Date, Payments Terms, Gross Sales, Amount To custs, Brand Name, MRP Price, Freight Payment terms, Order No, Despatch No`
2. Open the dashboard, go to **Update data**, and choose your `.xlsx` or `.csv` file.
3. Check the preview and save. The dashboard updates at once.

Notes:

- Uploaded data is saved **only in your own browser** (localStorage). Nothing is sent anywhere. Other people opening your GitHub Pages link see the sample data.
- To go back to the sample data, open the page with `?reset` at the end of the address, for example `index.html?reset`.
- The GST check assumes the home state is **Haryana** (9% CGST + 9% SGST inside the state, 18% IGST outside). Change it in `calcs.js` if yours is different.
- The city check uses the city list in `cityref.js`. Add your own cities there.
- To make a fresh sample data set, run `node tools/make-sample-data.js` (needs Node.js).

## Project structure

```
index.html          page layout and styles
app.js              start-up, filters, navigation, upload flow
calcs.js            all calculations and data checks
views.js            the 11 views
draws.js, charts.js chart drawing (d3)
takeaways.js        plain-language conclusions
ingest.js, xlsx.js  reading .xlsx / .csv uploads
lean.js, rt.js      small helpers
india.js            India state boundaries for the map
cityref.js          reference list of cities by state
local-store.js      browser storage for uploaded data
sample-data.js      invented sample data (generated)
data/               the same sample data as a CSV
tools/              sample data generator
vendor/d3.min.js    d3 v7
```

## Built with

- [D3.js](https://d3js.org) v7, ISC licence (© Mike Bostock)
- India state boundaries from [DataMeet](https://github.com/datameet/maps), CC BY 4.0
- Plain HTML, CSS and JavaScript

## Author

**Yogendra Singh**

If you find this useful, a ⭐ on the repository is appreciated.
